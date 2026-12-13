import { and, desc, eq } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { game, season, team } from "@/schema";
import { generatePin, hashPin } from "@/lib/auth/hash";
import {
  schoolConfig,
  resolveMaxPrepsUrl,
  NO_STAT_ENTRY_SPORTS,
  type Gender,
  type SportName,
} from "@/config/school.config";
import { maxPrepsSource } from "./maxpreps-source";
import { alertScraperFailure } from "./alert";
import type { ExternalGame, ExternalScheduleSource } from "./types";
import { withRunLog } from "./sync-log";

export interface ScheduleSyncSummary {
  teamsProcessed: number;
  gamesProcessed: number;
}

/** Same as syncAllSchedules, but writes a row to the sync run log (used by the cron job and "Run now"). */
export async function syncAllSchedulesLogged(): Promise<ScheduleSyncSummary> {
  return withRunLog("maxpreps_schedule", async () => {
    const summary = await syncAllSchedules();
    return {
      value: summary,
      summary: `${summary.teamsProcessed} teams checked, ${summary.gamesProcessed} games`,
    };
  });
}

/**
 * Syncs every configured sport/gender's schedule from the external source
 * (T023). A per-team failure is alerted (T024/FR-015) and does not stop
 * the rest of the run — one broken team page shouldn't take down every
 * other team's sync.
 */
export async function syncAllSchedules(
  source: ExternalScheduleSource = maxPrepsSource,
): Promise<ScheduleSyncSummary> {
  const summary: ScheduleSyncSummary = { teamsProcessed: 0, gamesProcessed: 0 };
  for (const offering of schoolConfig.sports) {
    for (const gender of offering.genders) {
      const teamSourceUrl = resolveMaxPrepsUrl(offering, gender);
      if (!teamSourceUrl) {
        continue; // not configured yet, or this gender has no MaxPreps page at all
      }
      const gamesProcessed = await syncTeamSchedule(
        source,
        offering.sport,
        gender,
        teamSourceUrl,
      );
      summary.teamsProcessed++;
      summary.gamesProcessed += gamesProcessed;
    }
  }
  return summary;
}

/**
 * Exported for direct per-team testing/resync, independent of
 * schoolConfig's URL list.
 *
 * T057 (US8 IRON RULE, eng-review Finding 2): the per-team fetch and
 * each game's upsert are now separate failure domains. Previously one
 * try/catch wrapped the whole `for` loop, so a single upsert throwing
 * (e.g. a unique-constraint race between two overlapping sync runs for
 * the same team) silently dropped every other game in that run. Each
 * upsert is now independently caught and alerted, matching the same
 * "one bad row doesn't block the rest" principle FR-021 already applies
 * to bulk roster import.
 */
export async function syncTeamSchedule(
  source: ExternalScheduleSource,
  sport: SportName,
  gender: Gender,
  teamSourceUrl: string,
): Promise<number> {
  // One query for every Team this sport/gender has ever had (typically 2-3
  // rows), not one query per game — each game then resolves against this
  // small in-memory list. Also the "no team configured at all yet" guard:
  // skip fetching entirely rather than make a pointless network call.
  const candidates = await loadSeasonTeams(sport, gender);
  if (candidates.length === 0) {
    return 0;
  }

  let externalGames;
  try {
    externalGames = await source.fetchSchedule({
      sport,
      gender,
      teamSourceUrl,
    });
  } catch (error) {
    alertScraperFailure({ sport, gender, error });
    return 0;
  }

  let processed = 0;
  for (const externalGame of externalGames) {
    try {
      // Resolved per-game from the external source's own date (not
      // "today") — a schedule page can legitimately include a game just
      // before/after a season boundary, and it belongs on whichever
      // season's Team actually covers that date.
      const teamId = resolveTeamIdForDate(candidates, externalGame.date);
      if (!teamId) {
        continue; // no Team covers this game's date — not a failure
      }
      await upsertGame(teamId, sport, externalGame);
      processed++;
    } catch (error) {
      alertScraperFailure({ sport, gender, error });
    }
  }
  return processed;
}

interface SeasonTeamCandidate {
  teamId: string;
  startDate: string;
  endDate: string;
}

/**
 * Every Team this sport/gender has ever had, across every Season, ordered
 * by season.startDate DESC — that order is what makes `resolveTeamIdForDate`'s
 * tie-break deterministic (see its own doc comment).
 */
async function loadSeasonTeams(
  sport: SportName,
  gender: Gender,
): Promise<SeasonTeamCandidate[]> {
  const rows = await db
    .select({
      teamId: team.id,
      startDate: season.startDate,
      endDate: season.endDate,
    })
    .from(team)
    .innerJoin(season, eq(team.seasonId, season.id))
    .where(and(eq(team.sport, sport), eq(team.gender, gender)))
    .orderBy(desc(season.startDate));
  return rows;
}

/**
 * The Team whose Season's date range covers `date` (data-model.md: a Team
 * belongs to exactly one Season, keyed by (sport, gender, seasonId)).
 * `candidates` must already be ordered by season.startDate DESC (see
 * `loadSeasonTeams`) — that ordering is a deliberate tie-break, not just a
 * stable sort: overlapping Season ranges for the same sport/gender should
 * never happen in clean data, but did once (a leftover test-seeded "Test
 * Season" row with a 2020–2099 range collided with the real current season
 * and silently absorbed synced games meant for it) — if it happens again,
 * this prefers the most recently *started* season rather than picking
 * arbitrarily.
 */
function resolveTeamIdForDate(
  candidates: SeasonTeamCandidate[],
  date: string,
): string | null {
  const match = candidates.find(
    (c) => c.startDate <= date && c.endDate >= date,
  );
  return match?.teamId ?? null;
}

/** Exported for reuse by run-sync.ts (the Athletic.net stat pipeline) — same lookup, resolved for today's date. */
export async function findCurrentTeamId(
  sport: SportName,
  gender: Gender,
): Promise<string | null> {
  const today = new Date().toISOString().slice(0, 10);
  const candidates = await loadSeasonTeams(sport, gender);
  return resolveTeamIdForDate(candidates, today);
}

/**
 * Creates a new Game (with a freshly generated PIN) or updates an existing
 * one's opponent/date/home-away/score when the external source changes
 * them post-sync (spec.md Edge Cases). Never touches `pin_hash` or
 * `pin_revoked` on an update — those belong to the stats-crew write path
 * and the admin, not the schedule sync.
 *
 * `gameStatus` auto-advances to `final_score_only` only for
 * `NO_STAT_ENTRY_SPORTS` (field hockey) once a score is present — FR-018
 * scopes that status to "field hockey games, and any MaxPreps-backfilled
 * historical game for OTHER sports" specifically. For every other sport's
 * current-season game, a score arriving here is just display data
 * alongside the normal scheduled → awaiting_stats → stats_submitted crew
 * flow — the crew is still expected to submit real per-athlete stats,
 * so this must NOT short-circuit that by flipping status early. The
 * historical backfill scripts (Phases 9-11) set `final_score_only`
 * directly themselves for their own sport scope, bypassing this function.
 */
async function upsertGame(
  teamId: string,
  sport: SportName,
  externalGame: ExternalGame,
): Promise<void> {
  const existing = await db
    .select({ id: game.id })
    .from(game)
    .where(eq(game.externalSourceId, externalGame.externalSourceId))
    .limit(1);

  let existingGame = existing[0];
  if (!existingGame) {
    const duplicate = await db
      .select({ id: game.id })
      .from(game)
      .where(
        and(
          eq(game.teamId, teamId),
          eq(game.date, externalGame.date),
          eq(game.opponent, externalGame.opponent),
        ),
      )
      .limit(1);
    existingGame = duplicate[0];
  }

  const hasScore =
    externalGame.teamScore !== undefined &&
    externalGame.opponentScore !== undefined;
  const advanceToFinalScoreOnly = hasScore && NO_STAT_ENTRY_SPORTS.has(sport);

  if (existingGame) {
    await db
      .update(game)
      .set({
        opponent: externalGame.opponent,
        date: externalGame.date,
        homeAway: externalGame.homeAway,
        externalSourceId: externalGame.externalSourceId,
        // Never clears an already-recorded score: the source reporting a
        // result once and then omitting it later (e.g. a transient parse
        // gap) shouldn't erase real data.
        ...(externalGame.teamScore !== undefined && {
          teamScore: externalGame.teamScore,
        }),
        ...(externalGame.opponentScore !== undefined && {
          opponentScore: externalGame.opponentScore,
        }),
        ...(advanceToFinalScoreOnly && { gameStatus: "final_score_only" }),
      })
      .where(eq(game.id, existingGame.id));
    return;
  }

  // The plaintext PIN exists only here and in the admin revoke-pin response
  // (contracts/admin-auth.md) — it's never recoverable once hashed. The
  // admin games list (Phase 8) uses revoke-pin to issue/re-view a code for
  // a scraper-created game.
  await db.insert(game).values({
    teamId,
    opponent: externalGame.opponent,
    date: externalGame.date,
    homeAway: externalGame.homeAway,
    externalSourceId: externalGame.externalSourceId,
    pinHash: hashPin(generatePin()),
    gameStatus: advanceToFinalScoreOnly ? "final_score_only" : "scheduled",
    teamScore: externalGame.teamScore,
    opponentScore: externalGame.opponentScore,
  });
}
