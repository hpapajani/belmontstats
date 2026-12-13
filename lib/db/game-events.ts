/**
 * The live-tracking tap log: saving taps, undoing them, and reading them back.
 *
 * The phone sends "operations" in order: add a play, or remove (undo) a play.
 * Each operation gets its own answer, so ONE bad play never blocks the others
 * (engineering finding 9): a phone that keeps resending a rejected batch would
 * otherwise get stuck forever.
 *
 *   saved     the play was stored
 *   duplicate we already had this play (the phone retried): fine, nothing to do
 *   removed   the play is gone (Undo). Removing something already gone is also fine
 *   rejected  the play is not allowed (reason says why): the phone shows "couldn't be saved"
 */
import { and, asc, count, eq, gt, isNull, inArray, sql, type SQL } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { game, gameEvent, rosterEntry, team } from "@/schema";
import type { SportName } from "@/config/school.config";
import { atLimit, findAction, isLiveSport, type LiveSport } from "@/config/live-actions";
import { canEnterStats, getEffectiveGameStatus } from "@/lib/game/effective-status";
import { EntryNotEligibleError, RecordNotFoundError } from "@/lib/errors";
import { countByAthlete } from "./derive-stats";

/** The most operations one request may carry (decision Q. 3: batches of up to 50). */
export const MAX_OPS_PER_REQUEST = 50;

export type OpResult =
  | { id: string; status: "saved" | "duplicate" | "removed" }
  | { id: string; status: "rejected"; reason: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DAY_MS = 24 * 60 * 60 * 1000;

/** Loads the game and checks that live tracking is allowed for it. */
export async function getLiveGame(gameId: string): Promise<{ sport: LiveSport; teamId: string }> {
  const rows = await db
    .select({ sport: team.sport, teamId: team.id, gameStatus: game.gameStatus, date: game.date })
    .from(game)
    .innerJoin(team, eq(game.teamId, team.id))
    .where(and(eq(game.id, gameId), isNull(game.deletedAt)))
    .limit(1);
  const row = rows[0];
  if (!row) throw new RecordNotFoundError("Game");
  const sport = row.sport as SportName;
  if (!isLiveSport(sport) || !canEnterStats(getEffectiveGameStatus(row.gameStatus, row.date, sport), sport)) {
    throw new EntryNotEligibleError();
  }
  return { sport, teamId: row.teamId };
}

interface RawOp {
  op?: unknown;
  id?: unknown;
  athleteId?: unknown;
  type?: unknown;
  x?: unknown;
  y?: unknown;
  occurredAt?: unknown;
}

/**
 * Applies a batch of operations in one transaction and returns one answer per operation, in order.
 * The game row is locked with FOR SHARE: many phones can add taps at once, but Finish
 * (which takes FOR UPDATE) waits for them and they wait for Finish. That is what makes
 * "a tap either made it into the published box score, or is flagged as late" always true.
 */
export async function applyOps(gameId: string, contributorName: string, rawOps: unknown[]): Promise<OpResult[]> {
  const { sport, teamId } = await getLiveGame(gameId);

  return db.transaction(async (tx) => {
    await tx.select({ id: game.id }).from(game).where(eq(game.id, gameId)).for("share");

    const roster = new Set(
      (await tx.select({ id: rosterEntry.athleteId }).from(rosterEntry).where(eq(rosterEntry.teamId, teamId))).map((r) => r.id),
    );
    const existing = await tx
      .select({ id: gameEvent.id, athleteId: gameEvent.athleteId, type: gameEvent.type, deletedAt: gameEvent.deletedAt })
      .from(gameEvent)
      .where(eq(gameEvent.gameId, gameId));

    // What we already know about this game. Python analogy: a dict { event_id: info }.
    const known = new Map(existing.map((e) => [e.id, { athleteId: e.athleteId, type: e.type, deleted: e.deletedAt !== null }]));
    const counts = countByAthlete(existing); // live (not undone) plays per player, for the limits

    const results: OpResult[] = [];
    // receivedAt is filled in by the database clock at the moment of the insert (see the late-tap rule), so it is an SQL value, not a Date
    const toInsert: (Omit<typeof gameEvent.$inferInsert, "receivedAt"> & { receivedAt: SQL })[] = [];
    const toRemove: string[] = [];
    const reject = (id: string, reason: string) => results.push({ id, status: "rejected", reason });

    for (const raw of rawOps as RawOp[]) {
      const id = typeof raw?.id === "string" ? raw.id : "";
      if (!UUID.test(id)) {
        reject(id, "bad id");
        continue;
      }

      if (raw.op === "remove") {
        const k = known.get(id);
        if (k && !k.deleted) {
          k.deleted = true;
          const c = counts.get(k.athleteId);
          if (c) c[k.type] = Math.max(0, (c[k.type] ?? 0) - 1);
          toRemove.push(id);
        }
        results.push({ id, status: "removed" }); // already gone is fine: Undo can be sent twice
        continue;
      }

      if (raw.op !== "add") {
        reject(id, "unknown operation");
        continue;
      }
      if (known.has(id)) {
        results.push({ id, status: "duplicate" });
        continue;
      }

      const action = typeof raw.type === "string" ? findAction(sport, raw.type) : undefined;
      if (!action) {
        reject(id, "unknown action");
        continue;
      }
      const athleteId = raw.athleteId === null || raw.athleteId === undefined ? null : raw.athleteId;
      if (athleteId !== null && (typeof athleteId !== "string" || !roster.has(athleteId))) {
        reject(id, "player is not on this team");
        continue;
      }
      const occurredMs = typeof raw.occurredAt === "string" ? Date.parse(raw.occurredAt) : NaN;
      if (Number.isNaN(occurredMs) || occurredMs > Date.now() + DAY_MS || occurredMs < Date.now() - 7 * DAY_MS) {
        reject(id, "bad time");
        continue;
      }
      // Shot location: both numbers or neither, and only for actions that ask for one.
      const hasX = raw.x !== null && raw.x !== undefined;
      const hasY = raw.y !== null && raw.y !== undefined;
      if (hasX !== hasY || (hasX && (typeof raw.x !== "number" || typeof raw.y !== "number" || !Number.isFinite(raw.x) || !Number.isFinite(raw.y) || Math.abs(raw.x) > 500 || Math.abs(raw.y) > 500))) {
        reject(id, "bad location");
        continue;
      }
      if (athleteId !== null && atLimit(sport, counts.get(athleteId) ?? {}, action.key)) {
        reject(id, "limit reached");
        continue;
      }

      known.set(id, { athleteId, type: action.key, deleted: false });
      const c = counts.get(athleteId) ?? {};
      c[action.key] = (c[action.key] ?? 0) + 1;
      counts.set(athleteId, c);
      toInsert.push({
        id,
        gameId,
        athleteId,
        type: action.key,
        x: action.asksLocation && hasX ? (raw.x as number) : null,
        y: action.asksLocation && hasY ? (raw.y as number) : null,
        contributorName,
        occurredAt: new Date(occurredMs),
        receivedAt: sql`clock_timestamp()`,
      });
      results.push({ id, status: "saved" });
    }

    // One multi-row insert for all new plays. A play whose id already exists is skipped, never an error.
    if (toInsert.length > 0) {
      await tx.insert(gameEvent).values(toInsert).onConflictDoNothing();
    }
    if (toRemove.length > 0) {
      await tx
        .update(gameEvent)
        .set({ deletedAt: sql`clock_timestamp()` })
        .where(and(eq(gameEvent.gameId, gameId), inArray(gameEvent.id, toRemove), isNull(gameEvent.deletedAt)));
    }
    return results;
  });
}

/**
 * Everything the review screen and other phones need: the live plays in the order they happened,
 * when the game was last published, and how many plays arrived after that ("new taps since Finish").
 */
export async function listEvents(gameId: string) {
  await getLiveGame(gameId);
  const events = await db
    .select({
      id: gameEvent.id,
      athleteId: gameEvent.athleteId,
      type: gameEvent.type,
      x: gameEvent.x,
      y: gameEvent.y,
      contributorName: gameEvent.contributorName,
      occurredAt: gameEvent.occurredAt,
    })
    .from(gameEvent)
    .where(and(eq(gameEvent.gameId, gameId), isNull(gameEvent.deletedAt)))
    .orderBy(asc(gameEvent.occurredAt));

  const [g] = await db.select({ finishedAt: game.finishedAt }).from(game).where(eq(game.id, gameId)).limit(1);
  const finishedAt = g?.finishedAt ?? null;
  let lateCount = 0;
  if (finishedAt) {
    const [row] = await db
      .select({ n: count() })
      .from(gameEvent)
      .where(and(eq(gameEvent.gameId, gameId), isNull(gameEvent.deletedAt), gt(gameEvent.receivedAt, finishedAt)));
    lateCount = row?.n ?? 0;
  }
  return { events, finishedAt, lateCount };
}
