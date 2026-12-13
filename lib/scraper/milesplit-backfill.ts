import { and, eq } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { game, gamePendingResult } from "@/schema";
import { generatePin, hashPin } from "@/lib/auth/hash";
import { mileSplitSource } from "./milesplit-source";
import { attachAthleteResult, matchRosterAthleteByName } from "./stat-sync";
import { findHistoricalTeamId } from "./maxpreps-backfill";
import { schoolConfig } from "@/config/school.config";
import type { Gender, SportName } from "@/config/school.config";
import type { ExternalStatResult, ExternalStatSource } from "./types";

/**
 * T082 (US6, FR-013/FR-014/FR-015/FR-016/FR-026/FR-048): one-time/on-
 * demand historical backfill of 2025-26 individual per-athlete results
 * from MileSplit for cross country, indoor track, and outdoor track.
 *
 * Unlike the ongoing sync (`stat-sync.ts`'s `syncStatsForTeam`), this
 * DOES create a Game for a meet that doesn't already have one —
 * `contracts/stat-sync.md`'s documented divergence between the two
 * consumers of the same `ExternalStatSource` adapter (FR-014 vs.
 * FR-027/028). Dedups on (team, date, opponent) per FR-026, same key
 * `backfill-maxpreps.ts` uses.
 */

const MILESPLIT_SPORTS: SportName[] = [
  "cross_country",
  "track",
  "outdoor_track",
];

/** FR-048: fixed, conservative delay between teams — milesplit-source.ts already paces its own many internal requests per team. */
const REQUEST_DELAY_MS = 1500;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** `mileSplitTeamUrl` + an explicit `?year=2025` so milesplit-source.ts queries the 2025-26 season instead of inferring "today"'s season. */
function toBackfillUrl(baseTeamUrl: string): string {
  const url = new URL(baseTeamUrl);
  url.searchParams.set("year", "2025");
  return url.toString();
}

/** FR-026's dedup key, reused: (team, date, opponent name), exact match. */
async function findExistingGameId(
  teamId: string,
  date: string,
  opponent: string,
): Promise<string | null> {
  const rows = await db
    .select({ id: game.id })
    .from(game)
    .where(
      and(
        eq(game.teamId, teamId),
        eq(game.date, date),
        eq(game.opponent, opponent),
      ),
    )
    .limit(1);
  return rows[0]?.id ?? null;
}

async function findOrCreateGame(
  teamId: string,
  result: ExternalStatResult,
): Promise<{ gameId: string; created: boolean }> {
  const existingId = await findExistingGameId(
    teamId,
    result.date,
    result.opponent,
  );
  if (existingId) {
    return { gameId: existingId, created: false };
  }
  const [created] = await db
    .insert(game)
    .values({
      teamId,
      opponent: result.opponent,
      date: result.date,
      homeAway: "home", // meets carry no real home/away signal (mirrors stat-sync.ts's createGameFromStatResult)
      gameStatus: "stats_synced",
      pinHash: hashPin(generatePin()),
    })
    .returning({ id: game.id });
  return { gameId: created!.id, created: true };
}

export interface TeamBackfillSummary {
  sport: SportName;
  gender: Gender;
  meetsInserted: number;
  meetsAlreadyExisted: number;
  athletesAttached: number;
  athletesUnmatched: number;
  failed: boolean;
  failureReason?: string;
}

/** Exported for direct per-team testing, independent of schoolConfig's URL list — mirrors backfillTeam's pattern in maxpreps-backfill.ts. */
export async function backfillMileSplitTeam(
  source: ExternalStatSource,
  sport: SportName,
  gender: Gender,
  teamSourceUrl: string,
): Promise<TeamBackfillSummary> {
  const summary: TeamBackfillSummary = {
    sport,
    gender,
    meetsInserted: 0,
    meetsAlreadyExisted: 0,
    athletesAttached: 0,
    athletesUnmatched: 0,
    failed: false,
  };

  const teamId = await findHistoricalTeamId(sport, gender);
  if (!teamId) {
    summary.failed = true;
    summary.failureReason =
      "No 2025-26 Team row found — run T077's seed script first";
    return summary;
  }

  let results;
  try {
    results = await source.fetchResults({ sport, gender, teamSourceUrl });
  } catch (error) {
    summary.failed = true;
    summary.failureReason =
      error instanceof Error ? error.message : String(error);
    return summary;
  }

  for (const result of results) {
    const { gameId, created } = await findOrCreateGame(teamId, result);
    if (created) {
      summary.meetsInserted++;
    } else {
      summary.meetsAlreadyExisted++;
    }

    for (const athleteResult of result.athleteResults) {
      const athleteId = await matchRosterAthleteByName(
        teamId,
        athleteResult.athleteName,
      );
      if (!athleteId) {
        // No roster exists yet for a 2025-26 historical team (FR-008
        // scoped roster entry to current teams only) — held for admin
        // review (`/admin/backfill-review`, schema/pending-result.ts)
        // rather than discarded or auto-created (founder decision
        // 2026-09-14). Re-run-safe: skip if this exact (game, athlete,
        // event) pending row already exists, same dedup spirit as
        // FR-026 — a re-run before the admin resolves it shouldn't pile
        // up duplicates.
        const alreadyPending = await db
          .select({ id: gamePendingResult.id })
          .from(gamePendingResult)
          .where(
            and(
              eq(gamePendingResult.gameId, gameId),
              eq(gamePendingResult.athleteName, athleteResult.athleteName),
              eq(gamePendingResult.eventName, athleteResult.eventName),
            ),
          )
          .limit(1);
        if (alreadyPending.length === 0) {
          await db.insert(gamePendingResult).values({
            gameId,
            teamId,
            athleteName: athleteResult.athleteName,
            eventName: athleteResult.eventName,
            resultValue: athleteResult.resultValue,
            resultType: athleteResult.resultType ?? null,
            place: athleteResult.place ?? null,
          });
        }
        summary.athletesUnmatched++;
        continue;
      }
      await attachAthleteResult({
        sport,
        gameId,
        athleteId,
        athleteResult,
        allowOverwrite: true, // a freshly backfilled game has no human edit yet
      });
      summary.athletesAttached++;
    }
  }

  return summary;
}

export interface MileSplitBackfillResult {
  summaries: TeamBackfillSummary[];
}

export async function runMileSplitBackfill(
  source: ExternalStatSource = mileSplitSource,
): Promise<MileSplitBackfillResult> {
  const summaries: TeamBackfillSummary[] = [];

  for (const offering of schoolConfig.sports) {
    if (!MILESPLIT_SPORTS.includes(offering.sport)) {
      continue;
    }
    const baseUrl = offering.mileSplitTeamUrl;
    if (!baseUrl) {
      continue;
    }
    for (const gender of offering.genders) {
      const summary = await backfillMileSplitTeam(
        source,
        offering.sport,
        gender,
        toBackfillUrl(baseUrl),
      );
      summaries.push(summary);
      await sleep(REQUEST_DELAY_MS);
    }
  }

  return { summaries };
}
