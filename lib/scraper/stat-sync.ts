import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { athlete, contributionRecord, game, rosterEntry } from "@/schema";
import { gameStatCrossCountry } from "@/schema/stats/cross-country";
import { gameStatTrackField } from "@/schema/stats/track-field";
import { generatePin, hashPin } from "@/lib/auth/hash";
import { invalidateSummaryCache } from "@/lib/ai-search/cache";
import type { SportName } from "@/config/school.config";
import type { ExternalStatResult } from "./types";

export interface StatSyncSummary {
  attached: number;
  skippedNoMatch: number;
  skippedUnmatchedAthletes: number;
  gamesCreated: number;
}

export interface StatSyncOptions {
  /**
   * AMENDED (Phase 8 finding, founder decision 2026-09-10): the original
   * FR-027/028 design had this sync NEVER create a Game — the MaxPreps
   * schedule sync owned that exclusively. Real URL resolution found
   * Belmont has no MaxPreps page at all for cross country or boys swim &
   * dive, so those teams would otherwise never get a Game row. When
   * true, a result with no matching Game creates one instead of being
   * skipped. Callers (run-sync.ts) derive this from
   * `resolveMaxPrepsUrl(offering, gender) === null` — i.e. it's true
   * only for a sport/gender MaxPreps genuinely has no page for, never for
   * one the schedule sync is still responsible for.
   */
  createGameIfMissing?: boolean;
}

/**
 * T059 (US8, FR-027/028, contracts/stat-sync.md): matches by (team, date)
 * — FR-026's key, reused. Generic over sport so one function serves swim
 * & dive, cross country, and both track sports.
 */
export async function syncStatsForTeam(
  teamId: string,
  sport: SportName,
  results: ExternalStatResult[],
  options: StatSyncOptions = {},
): Promise<StatSyncSummary> {
  const createGameIfMissing = options.createGameIfMissing ?? false;
  const summary: StatSyncSummary = {
    attached: 0,
    skippedNoMatch: 0,
    skippedUnmatchedAthletes: 0,
    gamesCreated: 0,
  };

  for (const result of results) {
    let matchedGame = await findGameByTeamAndDate(teamId, result.date);

    if (!matchedGame && createGameIfMissing) {
      matchedGame = await createGameFromStatResult(teamId, result);
      summary.gamesCreated++;
    }

    if (!matchedGame) {
      // NOT FOUND → log + skip. Not a sync failure (Edge Cases) — a meet
      // with no matching Game is expected, not an error.
      console.log(
        JSON.stringify({
          level: "INFO",
          event: "stat_sync_no_matching_game",
          teamId,
          date: result.date,
          opponent: result.opponent,
        }),
      );
      summary.skippedNoMatch++;
      continue;
    }

    const hasHumanEdit = await gameHasHumanEdit(matchedGame.id);

    for (const athleteResult of result.athleteResults) {
      const matchedAthleteId = await matchRosterAthleteByName(
        teamId,
        athleteResult.athleteName,
      );
      if (!matchedAthleteId) {
        console.log(
          JSON.stringify({
            level: "INFO",
            event: "stat_sync_unmatched_athlete",
            teamId,
            gameId: matchedGame.id,
            athleteName: athleteResult.athleteName,
          }),
        );
        summary.skippedUnmatchedAthletes++;
        continue;
      }

      await attachAthleteResult({
        sport,
        gameId: matchedGame.id,
        athleteId: matchedAthleteId,
        athleteResult,
        allowOverwrite: !hasHumanEdit,
      });
      summary.attached++;
    }

    // FR-036: a script populated this game. Idempotent — safe to set on
    // every matching sync run, including a re-sync of an already-synced
    // game (contracts/stat-sync.md "Sync vs. edit precedence" governs
    // the per-row writes above, not this status flag).
    await db
      .update(game)
      .set({ gameStatus: "stats_synced" })
      .where(eq(game.id, matchedGame.id));
  }

  // 003-v3-roadmap/search-architecture FR-008, research.md #3: this is
  // the single funnel point all 3 cron-driven sync paths (schedule sync,
  // weekly Athletic.net/SwimCloud, the MaxPreps manual trigger) write
  // through — one invalidation call site here covers all of them, same
  // as the entry API covers the other write path.
  if (summary.attached > 0) {
    await invalidateSummaryCache();
  }

  return summary;
}

/**
 * Only reached when `createGameIfMissing` is set — a sport/gender with no
 * MaxPreps page at all (Phase 8 finding). Dedups on (team, date), the
 * same key `findGameByTeamAndDate` above already checked immediately
 * before this is called, so no separate race window. `homeAway` defaults
 * to "home": Athletic.net/SwimCloud meet results carry no home/away signal
 * (a cross country/track meet or swim invitational isn't framed that
 * way), so there's nothing real to put here instead.
 */
async function createGameFromStatResult(
  teamId: string,
  result: ExternalStatResult,
): Promise<{ id: string }> {
  const [created] = await db
    .insert(game)
    .values({
      teamId,
      opponent: result.opponent,
      date: result.date,
      homeAway: "home",
      pinHash: hashPin(generatePin()),
      gameStatus: "stats_synced",
    })
    .returning({ id: game.id });
  return created!;
}

async function findGameByTeamAndDate(
  teamId: string,
  date: string,
): Promise<{ id: string } | null> {
  const rows = await db
    .select({ id: game.id })
    .from(game)
    .where(and(eq(game.teamId, teamId), eq(game.date, date)))
    .limit(1);
  return rows[0] ?? null;
}

async function gameHasHumanEdit(gameId: string): Promise<boolean> {
  const rows = await db
    .select({ id: contributionRecord.id })
    .from(contributionRecord)
    .where(
      and(
        eq(contributionRecord.gameId, gameId),
        // A first human entry ("submit", for example an admin entering stats) counts as a human
        // edit just like a later correction ("edit"), so a sync never overwrites either.
        inArray(contributionRecord.action, ["edit", "submit"]),
      ),
    )
    .limit(1);
  return rows.length > 0;
}

/** Best-effort, case-insensitive exact match on "First Last" against this team's roster (Edge Cases: unmatched is logged, not blocking). */
/** Exported for reuse by the (deleted) MileSplit backfill — same best-effort name matching, different Game-creation path. */
export async function matchRosterAthleteByName(
  teamId: string,
  athleteName: string,
): Promise<string | null> {
  return matchByFullName(athleteName, await getTeamRosterNames(teamId));
}

async function getTeamRosterNames(
  teamId: string,
): Promise<{ athleteId: string; firstName: string; lastName: string }[]> {
  return db
    .select({
      athleteId: athlete.id,
      firstName: athlete.firstName,
      lastName: athlete.lastName,
    })
    .from(rosterEntry)
    .innerJoin(athlete, eq(rosterEntry.athleteId, athlete.id))
    .where(eq(rosterEntry.teamId, teamId));
}

function matchByFullName(
  name: string,
  roster: { athleteId: string; firstName: string; lastName: string }[],
): string | null {
  const normalized = name.trim().toLowerCase().replace(/\s+/g, " ");
  const matches = roster.filter(
    (r) => `${r.firstName} ${r.lastName}`.trim().toLowerCase() === normalized,
  );
  return matches.length === 1 ? matches[0]!.athleteId : null;
}

export interface AttachInput {
  sport: SportName;
  gameId: string;
  athleteId: string;
  athleteResult: ExternalStatResult["athleteResults"][number];
  /** false once a human has edited this game — sync then only inserts genuinely new rows, never overwrites (contracts/stat-sync.md). */
  allowOverwrite: boolean;
}

/** Exported for reuse by the (deleted) MileSplit backfill — same per-sport stat-table write, different caller (a backfill inserting into a game it just created, vs. this module's own attach-to-existing-game path). */
export async function attachAthleteResult(input: AttachInput): Promise<void> {
  const { sport, gameId, athleteId, athleteResult } = input;

  if (sport === "cross_country") {
    await upsertCrossCountry(
      gameId,
      athleteId,
      athleteResult,
      input.allowOverwrite,
    );
    return;
  }
  if (sport === "track" || sport === "outdoor_track") {
    await upsertTrackField(
      gameId,
      athleteId,
      athleteResult,
      input.allowOverwrite,
    );
    return;
  }
  // Swim & dive was removed 2026-12-12 (legal audit T2.10), so every
  // synced sport is one of the two above.
}

async function upsertCrossCountry(
  gameId: string,
  athleteId: string,
  result: ExternalStatResult["athleteResults"][number],
  allowOverwrite: boolean,
): Promise<void> {
  const values = {
    gameId,
    athleteId,
    timeSeconds: result.resultValue,
    place: result.place,
  };
  const query = db.insert(gameStatCrossCountry).values(values);
  if (allowOverwrite) {
    await query.onConflictDoUpdate({
      target: [gameStatCrossCountry.gameId, gameStatCrossCountry.athleteId],
      set: { timeSeconds: values.timeSeconds, place: values.place },
    });
  } else {
    await query.onConflictDoNothing();
  }
}

async function upsertTrackField(
  gameId: string,
  athleteId: string,
  result: ExternalStatResult["athleteResults"][number],
  allowOverwrite: boolean,
): Promise<void> {
  const values = {
    gameId,
    athleteId,
    eventName: result.eventName,
    resultType: result.resultType ?? "time",
    resultValue: result.resultValue,
    place: result.place,
  };
  const query = db.insert(gameStatTrackField).values(values);
  if (allowOverwrite) {
    await query.onConflictDoUpdate({
      target: [
        gameStatTrackField.gameId,
        gameStatTrackField.athleteId,
        gameStatTrackField.eventName,
      ],
      set: {
        resultType: values.resultType,
        resultValue: values.resultValue,
        place: values.place,
      },
    });
  } else {
    await query.onConflictDoNothing();
  }
}

