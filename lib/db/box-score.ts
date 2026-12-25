import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import { safeRevalidatePath } from "@/lib/cache/revalidate";
import { db } from "@/lib/db/client";
import { contributionRecord, game, gameEvent, rosterEntry, team } from "@/schema";
import { gameStatCrossCountry } from "@/schema/stats/cross-country";
import { gameStatTrackField } from "@/schema/stats/track-field";
import { statShapeBySport, type SportName } from "@/config/school.config";
import {
  canEnterStats,
  getEffectiveGameStatus,
} from "@/lib/game/effective-status";
import {
  EmptySubmissionError,
  EntryNotEligibleError,
  RecordNotFoundError,
  StatValidationError,
  TransactionAbortedError,
} from "@/lib/errors";
import { isLiveSport } from "@/config/live-actions";
import { deriveStatSubmissions } from "./derive-stats";
import {
  buildStatRows,
  type StatSubmissionInput,
  type StatTable,
} from "./stat-shapes";

export interface SubmitBoxScoreInput {
  gameId: string;
  contributorName: string;
  stats: StatSubmissionInput[];
  ipAddress: string;
  /** Admin override: skip the "is entry switched off for this game?" check. */
  asAdmin?: boolean;
}

export interface SubmitBoxScoreResult {
  gameId: string;
  gameStatus: "stats_submitted" | "corrected" | "stats_synced";
  contributionId: string;
}

/**
 * Box-score write path (FR-005–FR-012, FR-016, FR-027). All per-sport stat
 * rows plus the game_status update plus the audit record are written in
 * one short transaction (ARCH-005/006) — either the whole submission
 * lands or none of it does. "Edit" and "submit" are the same operation:
 * existing stat rows for the game are fully replaced (delete + insert),
 * which is also what makes a duplicate/double-clicked request idempotent
 * (FR-011) — replaying the same rows twice leaves the same final state.
 */
export async function submitBoxScore(
  input: SubmitBoxScoreInput,
): Promise<SubmitBoxScoreResult> {
  if (input.stats.length === 0) {
    throw new EmptySubmissionError();
  }

  const { sport, teamId } = await getGameContext(input.gameId, input.asAdmin);

  // Security (audit F13): every athlete in the submission must be on THIS team's
  // roster. Without this, anyone holding a game PIN could attach stats to any
  // athlete in the database.
  const submittedIds = [...new Set(input.stats.map((s) => s.athleteId))];
  const uuidShape = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;
  if (submittedIds.some((id) => typeof id !== "string" || !uuidShape.test(id))) {
    throw new StatValidationError("athleteId", "Each player id must be a valid id");
  }
  const onRoster = await db
    .select({ id: rosterEntry.athleteId })
    .from(rosterEntry)
    .where(
      and(
        eq(rosterEntry.teamId, teamId),
        inArray(rosterEntry.athleteId, submittedIds),
      ),
    );
  const rosterIds = new Set(onRoster.map((r) => r.id));
  const stranger = submittedIds.find((id) => !rosterIds.has(id));
  if (stranger !== undefined) {
    throw new StatValidationError(
      "athleteId",
      "One of the players is not on this team's roster",
    );
  }

  // FR-031/FR-047 defense-in-depth: entry-page-data.ts already blocks
  // the read path (404), but the write path re-checks independently in
  // case a request bypasses the page (e.g. a replayed/direct API call).
  const shape = statShapeBySport[sport];
  const { table, rows } = buildStatRows(shape, input.gameId, input.stats);

  let result: SubmitBoxScoreResult;
  try {
    result = await runSubmissionTransaction(input, table, rows);
  } catch {
    try {
      result = await runSubmissionTransaction(input, table, rows);
    } catch {
      throw new TransactionAbortedError();
    }
  }

  // T045: on-demand ISR revalidation — the box-score page just changed,
  // and the team/home pages' status labels for this game may have too.
  safeRevalidatePath(`/box-score/${input.gameId}`);
  safeRevalidatePath(`/team/${teamId}`);
  safeRevalidatePath("/");

  return result;
}

/**
 * Live tracking Finish: publish the box score from the tap log.
 *
 * Inside ONE transaction it (1) locks the game row so no new tap can slip in half way,
 * (2) reads every tap that was not undone, (3) works out the totals, and (4) writes them with
 * the same code the old forms use. Taps that arrive AFTER this commits get a later time than
 * game.finished_at, which is how the review screen spots "N new taps since Finish".
 * Pressing Finish again (after reopening) republishes everything, including late taps.
 */
export async function finishLiveGame(input: {
  gameId: string;
  contributorName: string;
  ipAddress: string;
  asAdmin?: boolean;
}): Promise<SubmitBoxScoreResult> {
  const { sport, teamId } = await getGameContext(input.gameId, input.asAdmin);
  if (!isLiveSport(sport)) {
    throw new EntryNotEligibleError();
  }
  const shape = statShapeBySport[sport];
  const result = await db.transaction(async (tx) => {
    await tx.select({ id: game.id }).from(game).where(eq(game.id, input.gameId)).for("update");
    const events = await tx
      .select({ athleteId: gameEvent.athleteId, type: gameEvent.type, deletedAt: gameEvent.deletedAt })
      .from(gameEvent)
      .where(eq(gameEvent.gameId, input.gameId));
    const stats = deriveStatSubmissions(shape, events);
    if (stats.length === 0) {
      throw new EmptySubmissionError();
    }
    const { table, rows } = buildStatRows(shape, input.gameId, stats);
    return writeSubmission(tx, input, table, rows, true);
  });
  safeRevalidatePath(`/box-score/${input.gameId}`);
  safeRevalidatePath(`/team/${teamId}`);
  safeRevalidatePath("/");
  return result;
}

async function getGameContext(
  gameId: string,
  asAdmin = false,
): Promise<{ sport: SportName; teamId: string }> {
  const rows = await db
    .select({
      sport: team.sport,
      teamId: team.id,
      gameStatus: game.gameStatus,
      date: game.date,
    })
    .from(game)
    .innerJoin(team, eq(game.teamId, team.id))
    .where(and(eq(game.id, gameId), isNull(game.deletedAt)))
    .limit(1);
  const row = rows[0];
  if (!row) {
    throw new RecordNotFoundError("Game");
  }
  const sport = row.sport as SportName;
  const effectiveStatus = getEffectiveGameStatus(row.gameStatus, row.date, sport);
  if (!asAdmin && !canEnterStats(effectiveStatus, sport)) {
    throw new EntryNotEligibleError();
  }
  return { sport, teamId: row.teamId };
}

async function runSubmissionTransaction(
  input: SubmitBoxScoreInput,
  table: StatTable,
  rows: Record<string, unknown>[],
): Promise<SubmitBoxScoreResult> {
  return db.transaction((tx) => writeSubmission(tx, input, table, rows));
}

/**
 * The actual writes, given an already-open transaction: replace the stat rows, set the game
 * status, add the audit row. Split out so live-tracking Finish can run it inside its own
 * transaction (which first locks the game and reads the tap log). `markFinished` also stamps
 * game.finished_at, so taps that arrive later can be counted as "new taps since Finish".
 */
async function writeSubmission(
  tx: Tx,
  input: Omit<SubmitBoxScoreInput, "stats">, // the writes do not need the stats list: the rows are already built
  table: StatTable,
  rows: Record<string, unknown>[],
  markFinished = false,
): Promise<SubmitBoxScoreResult> {
  const [currentGame] = await tx
    .select({ gameStatus: game.gameStatus })
    .from(game)
    .where(eq(game.id, input.gameId))
    .limit(1);
  const isSyncedEdit = currentGame?.gameStatus === "stats_synced";
  const isEdit =
    isSyncedEdit ||
    currentGame?.gameStatus === "stats_submitted" ||
    currentGame?.gameStatus === "corrected";
  // T069 (contracts/stat-sync.md "Sync vs. edit precedence"): a human
  // edit of an already-synced game stays stats_synced, not corrected —
  // that value is reserved for a human's own initial submission.
  const newStatus = isSyncedEdit
    ? "stats_synced"
    : isEdit
      ? "corrected"
      : "stats_submitted";

  if (isSyncedEdit) {
    // Per-row upsert, not delete-then-insert-all: a synced game's
    // correction touches one athlete's line at a time (FR-047), and a
    // full replace would silently wipe every other athlete's already-
    // synced result the human didn't happen to re-enter in this
    // submission.
    for (const row of rows) {
      await upsertSyncedRow(tx, table, row);
    }
  } else {
    await tx.delete(table).where(eq(table.gameId, input.gameId));
    if (rows.length > 0) {
      // `rows` is shaped correctly for whichever table `buildStatRows`
      // chose (lib/db/stat-shapes.ts) — the cast just bridges the
      // union-table type Drizzle can't narrow generically across `StatTable`.
      await tx.insert(table).values(rows as never[]);
    }
  }

  await tx
    .update(game)
    .set(
      markFinished
        ? { gameStatus: newStatus, finishedAt: sql`clock_timestamp()` }
        : { gameStatus: newStatus },
    )
    .where(eq(game.id, input.gameId));

  const [contribution] = await tx
    .insert(contributionRecord)
    .values({
      gameId: input.gameId,
      contributorName: input.contributorName,
      action: isEdit ? "edit" : "submit",
      resource: input.gameId,
      ipAddress: input.ipAddress,
    })
    .returning({ id: contributionRecord.id });

  return {
    gameId: input.gameId,
    gameStatus: newStatus,
    contributionId: contribution!.id,
  };

}

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/**
 * Upserts one row for a `stats_synced` game's correction (T069) — keyed
 * on each auto-synced shape's natural conflict target, the same targets
 * `lib/scraper/stat-sync.ts` upserts against. Only the auto-synced
 * shapes (cross country, track) can ever reach `stats_synced` (FR-031),
 * so this only needs to handle those.
 */
async function upsertSyncedRow(
  tx: Tx,
  table: StatTable,
  row: Record<string, unknown>,
): Promise<void> {
  if (table === gameStatCrossCountry) {
    await tx
      .insert(gameStatCrossCountry)
      .values(row as never)
      .onConflictDoUpdate({
        target: [gameStatCrossCountry.gameId, gameStatCrossCountry.athleteId],
        set: { timeSeconds: row.timeSeconds as number, place: row.place as number | null },
      });
  } else if (table === gameStatTrackField) {
    await tx
      .insert(gameStatTrackField)
      .values(row as never)
      .onConflictDoUpdate({
        target: [
          gameStatTrackField.gameId,
          gameStatTrackField.athleteId,
          gameStatTrackField.eventName,
        ],
        set: {
          resultType: row.resultType as "time" | "distance",
          resultValue: row.resultValue as number,
          place: row.place as number | null,
        },
      });
  }
  // No other shape can reach stats_synced (FR-031) — nothing else to handle.
}
