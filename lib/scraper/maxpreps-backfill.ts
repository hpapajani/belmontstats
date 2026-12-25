import { and, eq, gte, lte } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { game, season, team } from "@/schema";
import { generatePin, hashPin } from "@/lib/auth/hash";
import { maxPrepsSource } from "./maxpreps-source";
import { schoolConfig, resolveMaxPrepsUrl } from "@/config/school.config";
import type { Gender, SportName } from "@/config/school.config";
import type { ExternalScheduleSource } from "./types";
import { addDaysIso } from "@/lib/game/effective-status";
import { getLastSuccessStart, withRunLog } from "./sync-log";
import { schoolDateOf } from "@/lib/admin/format";

/**
 * T078 (US5, FR-012/FR-014/FR-015/FR-016/FR-026/FR-048): one-time/on-
 * demand historical backfill of 2025-26 final scores from MaxPreps.
 * Business logic lives here (testable, mirrors `stat-sync.ts`'s
 * lib/scraper placement); `scripts/backfill-maxpreps.ts` is the thin CLI
 * entry point that calls `runMaxPrepsBackfill()`.
 */

/** FR-012's exact scope — cross_country/track/outdoor_track excluded (US6 owns those via Athletic.net). Swim & dive was removed 2026-12-12 (legal audit T2.10). */
export const MAXPREPS_BACKFILL_SPORTS = new Set<SportName>([
  "soccer",
  "ice_hockey",
  "volleyball",
  "baseball",
  "softball",
  "lacrosse",
  "tennis",
  "rugby",
  "field_hockey",
]);

/** FR-048: fixed, conservative delay between requests. */
export const REQUEST_DELAY_MS = 1500;

/** The 2025-26 school year, for both the MaxPreps URL suffix and locating the right historical Team row. */
const SEASON_URL_SUFFIX = "25-26";
const SEASON_RANGE = { start: "2025-07-01", end: "2026-06-30" };

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function toSeasonScheduleUrl(baseTeamUrl: string): string {
  return `${baseTeamUrl.replace(/\/$/, "")}/${SEASON_URL_SUFFIX}/schedule/`;
}

/** Unlike sync.ts's findCurrentTeamId (today's date), the backfill needs the 2025-26 Team specifically, regardless of today's date. */
export async function findHistoricalTeamId(
  sport: SportName,
  gender: Gender,
): Promise<string | null> {
  const rows = await db
    .select({ id: team.id })
    .from(team)
    .innerJoin(season, eq(team.seasonId, season.id))
    .where(
      and(
        eq(team.sport, sport),
        eq(team.gender, gender),
        gte(season.startDate, SEASON_RANGE.start),
        lte(season.startDate, SEASON_RANGE.end),
      ),
    )
    .limit(1);
  return rows[0]?.id ?? null;
}

/** FR-026's dedup key, reused: (team, date, opponent name), exact match. Known accepted risk: opponent-name spelling drift could miss a true duplicate (spec.md Clarifications). */
export async function gameAlreadyExists(
  teamId: string,
  date: string,
  opponent: string,
): Promise<boolean> {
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
  return rows.length > 0;
}

export interface TeamBackfillSummary {
  sport: SportName;
  gender: Gender;
  inserted: number;
  skippedDuplicate: number;
  skippedNoScore: number;
  /** Games dated before the incremental start date (already covered by an earlier run). */
  skippedOlder: number;
  failed: boolean;
  failureReason?: string;
}

/** Exported for direct per-team testing, independent of schoolConfig's URL list — mirrors sync.ts's syncTeamSchedule pattern. */
export async function backfillTeam(
  source: ExternalScheduleSource,
  sport: SportName,
  gender: Gender,
  scheduleUrl: string,
  /** Incremental start: only games dated on or after this "YYYY-MM-DD" are considered. null = full history. */
  since: string | null = null,
): Promise<TeamBackfillSummary> {
  const summary: TeamBackfillSummary = {
    sport,
    gender,
    inserted: 0,
    skippedDuplicate: 0,
    skippedNoScore: 0,
    skippedOlder: 0,
    failed: false,
  };

  const teamId = await findHistoricalTeamId(sport, gender);
  if (!teamId) {
    summary.failed = true;
    summary.failureReason =
      "No 2025-26 Team row found — run T077's seed script first";
    return summary;
  }

  let games;
  try {
    games = await source.fetchSchedule({
      sport,
      gender,
      teamSourceUrl: scheduleUrl,
    });
  } catch (error) {
    // FR-016: a team whose page can't be fetched/parsed is skipped, the
    // rest of the run continues.
    summary.failed = true;
    summary.failureReason =
      error instanceof Error ? error.message : String(error);
    return summary;
  }

  for (const externalGame of games) {
    if (since !== null && externalGame.date < since) {
      summary.skippedOlder++;
      continue;
    }
    if (
      externalGame.teamScore === undefined ||
      externalGame.opponentScore === undefined
    ) {
      // FR-012 is final scores only — an unplayed/unreported game has
      // nothing to backfill.
      summary.skippedNoScore++;
      continue;
    }
    const exists = await gameAlreadyExists(
      teamId,
      externalGame.date,
      externalGame.opponent,
    );
    if (exists) {
      summary.skippedDuplicate++;
      continue;
    }
    await db.insert(game).values({
      teamId,
      opponent: externalGame.opponent,
      date: externalGame.date,
      homeAway: externalGame.homeAway,
      gameStatus: "final_score_only",
      teamScore: externalGame.teamScore,
      opponentScore: externalGame.opponentScore,
      // Every game still gets a hashed PIN at creation (data-model.md
      // Game entity note) even though a final_score_only backfilled game
      // has no crew-entry use for it — keeps the column NOT NULL
      // invariant uniform across every game-creation path.
      pinHash: hashPin(generatePin()),
    });
    summary.inserted++;
  }

  return summary;
}

export interface MaxPrepsBackfillResult {
  summaries: TeamBackfillSummary[];
  totals: {
    inserted: number;
    skippedDuplicate: number;
    skippedNoScore: number;
    failedTeams: number;
  };
  /** True when the time budget ran out before every team was done. Run again to finish (finished teams are skipped by the duplicate check). */
  stoppedEarly: boolean;
}

export interface BackfillOptions {
  /** See backfillTeam's `since`. */
  since?: string | null;
  /** Stop starting new teams after this moment (ms since 1970). Keeps one request under the host's time limit. */
  deadlineMs?: number;
}

export async function runMaxPrepsBackfill(
  source: ExternalScheduleSource = maxPrepsSource,
  options: BackfillOptions = {},
): Promise<MaxPrepsBackfillResult> {
  const summaries: TeamBackfillSummary[] = [];
  let stoppedEarly = false;

  for (const offering of schoolConfig.sports) {
    if (!MAXPREPS_BACKFILL_SPORTS.has(offering.sport)) {
      continue;
    }
    for (const gender of offering.genders) {
      const baseUrl = resolveMaxPrepsUrl(offering, gender);
      if (!baseUrl) {
        continue; // no MaxPreps page for this sport/gender (Phase 8 finding)
      }
      // Chunking: if the time budget is gone, stop cleanly instead of being killed mid-team.
      if (options.deadlineMs !== undefined && Date.now() > options.deadlineMs) {
        stoppedEarly = true;
        continue;
      }
      const scheduleUrl = toSeasonScheduleUrl(baseUrl);
      const summary = await backfillTeam(
        source,
        offering.sport,
        gender,
        scheduleUrl,
        options.since ?? null,
      );
      summaries.push(summary);
      await sleep(REQUEST_DELAY_MS);
    }
  }

  const totals = summaries.reduce(
    (acc, s) => ({
      inserted: acc.inserted + s.inserted,
      skippedDuplicate: acc.skippedDuplicate + s.skippedDuplicate,
      skippedNoScore: acc.skippedNoScore + s.skippedNoScore,
      failedTeams: acc.failedTeams + (s.failed ? 1 : 0),
    }),
    { inserted: 0, skippedDuplicate: 0, skippedNoScore: 0, failedTeams: 0 },
  );

  return { summaries, totals, stoppedEarly };
}

/** How far back an incremental run re-checks, to catch games whose score was posted late. Safe because duplicates are skipped. */
export const INCREMENTAL_OVERLAP_DAYS = 7;

/** The Sync page's "Run now" for the backfill: incremental, logged, time-boxed. */
export async function runIncrementalBackfill(
  source: ExternalScheduleSource = maxPrepsSource,
  budgetMs = 240_000,
): Promise<MaxPrepsBackfillResult> {
  return withRunLog("maxpreps_backfill", async () => {
    const lastSuccess = await getLastSuccessStart("maxpreps_backfill");
    // First run (no log row) = full history. Otherwise start a little before the last run.
    const since = lastSuccess ? addDaysIso(schoolDateOf(lastSuccess), -INCREMENTAL_OVERLAP_DAYS) : null;
    const result = await runMaxPrepsBackfill(source, { since, deadlineMs: Date.now() + budgetMs });
    const t = result.totals;
    const summary =
      `${t.inserted} new ${t.inserted === 1 ? "event" : "events"}` +
      (t.failedTeams > 0 ? `, ${t.failedTeams} teams failed` : "") +
      (result.stoppedEarly ? ". Stopped early: run again to finish" : "");
    return { value: result, summary, status: result.stoppedEarly ? ("partial" as const) : ("success" as const) };
  });
}
