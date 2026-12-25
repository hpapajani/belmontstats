import { and, desc, eq, inArray } from "drizzle-orm";
import { db } from "@/lib/db/client";
import {
  athlete,
  athleteNickname,
  contributionRecord,
  game,
  gameEvent,
  mergeLog,
  rosterEntry,
  team,
} from "@/schema";
import {
  InvalidMergeError,
  MergeConflictsUnresolvedError,
  RecordNotFoundError,
  UndoBlockedError,
} from "@/lib/errors";
import { safeRevalidatePath } from "@/lib/cache/revalidate";
import { formatSportLabel } from "@/lib/game/labels";
import type { SportName } from "@/config/school.config";
import { STAT_TABLES, numericColumns, rowKey, type StatTableInfo } from "@/lib/db/athlete-tables";

/**
 * Merging two athlete records that are really the same person.
 *
 * Words: the SURVIVOR is the record we keep, the LOSER is the record that gets
 * deleted after everything it owns is moved onto the survivor.
 *
 * Everything below runs inside ONE database transaction (think: a Python `try`
 * block where any error undoes every change made so far), so a merge either
 * fully happens or not at all.
 *
 * Three public functions:
 *   previewMerge()  - read-only: both athletes' facts + the "both have stats for the same game" list
 *   mergeAthletes() - does the merge and saves a snapshot (merge_log) so it can be undone
 *   undoMerge()     - puts the snapshot back
 */

type Row = Record<string, unknown>;
type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/** What the admin chose for ONE game where both athletes have a stat row. */
export interface MergeResolution {
  /** Real table name, e.g. "game_stat_invasion". */
  table: string;
  /** Row key from rowKey(): the game id, plus "|event" for track. */
  key: string;
  choice: "survivor" | "loser" | "sum" | "manual";
  /** Only for choice "manual": the numbers the admin typed, by column name (e.g. goals: 2). */
  values?: Record<string, number>;
}

export interface AthleteSummary {
  id: string;
  firstName: string;
  lastName: string;
  classYear: number | null;
  isHidden: boolean;
  avatarUrl: string | null;
  bannerDesktopUrl: string | null;
  teams: string[];
  gamesWithStats: number;
  statRows: number;
}

export interface MergeConflict {
  table: string;
  key: string;
  label: string;
  kind: "counts" | "marks";
  gameId: string;
  eventName: string | null;
  gameLabel: string;
  survivorValues: Row;
  loserValues: Row;
  /** Columns that can be typed in by hand. */
  columns: string[];
}

export interface MergePreview {
  survivor: AthleteSummary;
  loser: AthleteSummary;
  conflicts: MergeConflict[];
  /** True when either athlete is hidden (the merged athlete will be hidden too). */
  willBeHidden: boolean;
}

// ---------------------------------------------------------------- reading helpers

async function loadStatRows(tx: Tx | typeof db, athleteId: string): Promise<Map<string, Row[]>> {
  const out = new Map<string, Row[]>();
  for (const info of STAT_TABLES) {
    const rows = (await tx.select().from(info.table).where(eq(info.table.athleteId, athleteId))) as Row[];
    out.set(info.sqlName, rows);
  }
  return out;
}

async function summarize(tx: Tx | typeof db, a: typeof athlete.$inferSelect): Promise<AthleteSummary> {
  const teamRows = await tx
    .select({ sport: team.sport, gender: team.gender })
    .from(rosterEntry)
    .innerJoin(team, eq(rosterEntry.teamId, team.id))
    .where(eq(rosterEntry.athleteId, a.id));
  const stats = await loadStatRows(tx, a.id);
  const gameIds = new Set<string>();
  let statRows = 0;
  for (const rows of stats.values()) {
    for (const r of rows) {
      gameIds.add(String(r.gameId));
      statRows += 1;
    }
  }
  return {
    id: a.id,
    firstName: a.firstName,
    lastName: a.lastName,
    classYear: a.classYear,
    isHidden: a.isHidden,
    avatarUrl: a.avatarUrl,
    bannerDesktopUrl: a.bannerDesktopUrl,
    teams: teamRows.map((t) => formatSportLabel(t.sport as SportName, t.gender)),
    gamesWithStats: gameIds.size,
    statRows,
  };
}

/** Looks up "Oct 3 vs Newton North" style labels for a set of game ids. */
async function gameLabels(tx: Tx | typeof db, ids: string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  if (ids.length === 0) return out;
  const rows = await tx.select({ id: game.id, opponent: game.opponent, date: game.date }).from(game).where(inArray(game.id, ids));
  for (const g of rows) out.set(g.id, `${g.date} vs ${g.opponent}`);
  return out;
}

/** Finds every (table, key) where BOTH athletes have a row. */
function findConflicts(survivorStats: Map<string, Row[]>, loserStats: Map<string, Row[]>) {
  const found: { info: StatTableInfo; key: string; survivorRow: Row; loserRow: Row }[] = [];
  for (const info of STAT_TABLES) {
    const survivorByKey = new Map((survivorStats.get(info.sqlName) ?? []).map((r) => [rowKey(info, r), r]));
    for (const lr of loserStats.get(info.sqlName) ?? []) {
      const sr = survivorByKey.get(rowKey(info, lr));
      if (sr) found.push({ info, key: rowKey(info, lr), survivorRow: sr, loserRow: lr });
    }
  }
  return found;
}

/** Only the stat columns (no ids), so the screen can show "2 goals, 1 assist". */
function valuesOf(info: StatTableInfo, row: Row): Row {
  const out: Row = {};
  for (const [k, v] of Object.entries(row)) {
    if (k === "athleteId" || k === "gameId" || k === "id") continue;
    if (info.keyColumns.includes(k) && k !== "eventName") continue;
    out[k] = v;
  }
  return out;
}

export async function previewMerge(survivorId: string, loserId: string): Promise<MergePreview> {
  if (survivorId === loserId) throw new InvalidMergeError("Pick two different athletes");
  const [s] = await db.select().from(athlete).where(eq(athlete.id, survivorId)).limit(1);
  const [l] = await db.select().from(athlete).where(eq(athlete.id, loserId)).limit(1);
  if (!s || !l) throw new RecordNotFoundError("Athlete");

  const survivorStats = await loadStatRows(db, s.id);
  const loserStats = await loadStatRows(db, l.id);
  const found = findConflicts(survivorStats, loserStats);
  const labels = await gameLabels(db, [...new Set(found.map((f) => String(f.loserRow.gameId)))]);

  return {
    survivor: await summarize(db, s),
    loser: await summarize(db, l),
    willBeHidden: s.isHidden || l.isHidden,
    conflicts: found.map((f) => ({
      table: f.info.sqlName,
      key: f.key,
      label: f.info.label,
      kind: f.info.kind,
      gameId: String(f.loserRow.gameId),
      eventName: typeof f.loserRow.eventName === "string" ? f.loserRow.eventName : null,
      gameLabel: labels.get(String(f.loserRow.gameId)) ?? "Unknown game",
      survivorValues: valuesOf(f.info, f.survivorRow),
      loserValues: valuesOf(f.info, f.loserRow),
      columns: numericColumns(f.info),
    })),
  };
}

// ---------------------------------------------------------------- merge

/** Works out the final stat values for one conflicting game from the admin's choice. */
function resolveRow(info: StatTableInfo, survivorRow: Row, loserRow: Row, res: MergeResolution): Row {
  const cols = numericColumns(info);
  switch (res.choice) {
    case "survivor":
      return survivorRow;
    case "loser":
      // Keep the survivor row's own id (track rows have one) so only the stat values change.
      return { ...loserRow, athleteId: survivorRow.athleteId, ...("id" in survivorRow ? { id: survivorRow.id } : {}) };
    case "sum": {
      if (info.kind !== "counts") throw new InvalidMergeError("Times, places and results can't be added together");
      const out: Row = { ...survivorRow };
      for (const c of cols) out[c] = Number(survivorRow[c] ?? 0) + Number(loserRow[c] ?? 0);
      return out;
    }
    case "manual": {
      const out: Row = { ...survivorRow };
      for (const [name, value] of Object.entries(res.values ?? {})) {
        if (!cols.includes(name)) throw new InvalidMergeError(`"${name}" can't be edited for this stat`);
        if (typeof value !== "number" || !Number.isFinite(value) || value < 0) {
          throw new InvalidMergeError("Typed-in numbers must be zero or higher");
        }
        out[name] = value;
      }
      return out;
    }
    default:
      throw new InvalidMergeError("Unknown choice for a game");
  }
}

/** A "where" that matches one row of a stat table for one athlete. */
function rowWhere(info: StatTableInfo, athleteId: string, row: Row) {
  return and(eq(info.table.athleteId, athleteId), ...info.keyColumns.map((c) => eq(info.table[c], row[c])));
}

/** Everything the merge changed, saved so undoMerge() can reverse it. */
interface Snapshot {
  loserAthlete: Row;
  survivorBefore: Row;
  stats: { table: string; loserBefore: Row; survivorBefore: Row | null; after: Row }[];
  roster: { loserBefore: Row; survivorBefore: Row | null }[];
  nicknames: { loserBefore: Row[] };
  eventIds: string[];
}

export interface MergeInput {
  survivorId: string;
  loserId: string;
  resolutions: MergeResolution[];
  ipAddress: string;
}

export async function mergeAthletes(input: MergeInput): Promise<{ mergeId: string }> {
  if (input.survivorId === input.loserId) throw new InvalidMergeError("Pick two different athletes");

  const result = await db.transaction(async (tx) => {
    // Lock both rows so two admins merging at once can't interfere (smaller id first avoids deadlock).
    const ids = [input.survivorId, input.loserId].sort();
    const locked = await tx.select().from(athlete).where(inArray(athlete.id, ids)).orderBy(athlete.id).for("update");
    const s = locked.find((a) => a.id === input.survivorId);
    const l = locked.find((a) => a.id === input.loserId);
    if (!s || !l) throw new RecordNotFoundError("Athlete"); // e.g. someone already merged it

    const snapshot: Snapshot = {
      loserAthlete: { ...l },
      survivorBefore: { ...s },
      stats: [],
      roster: [],
      nicknames: { loserBefore: [] },
      eventIds: [],
    };

    // ---- 1. Stat rows (10 tables) ----
    const survivorStats = await loadStatRows(tx, s.id);
    const loserStats = await loadStatRows(tx, l.id);
    const conflicts = findConflicts(survivorStats, loserStats);
    const given = new Map(input.resolutions.map((r) => [`${r.table}::${r.key}`, r]));
    const missing = conflicts.filter((c) => !given.has(`${c.info.sqlName}::${c.key}`));
    if (missing.length > 0) throw new MergeConflictsUnresolvedError(missing.length);

    for (const info of STAT_TABLES) {
      const survivorByKey = new Map((survivorStats.get(info.sqlName) ?? []).map((r) => [rowKey(info, r), r]));
      for (const lr of loserStats.get(info.sqlName) ?? []) {
        const sr = survivorByKey.get(rowKey(info, lr));
        if (!sr) {
          // Only the loser has this game: just re-point the row at the survivor.
          await tx.update(info.table).set({ athleteId: s.id } as never).where(rowWhere(info, l.id, lr));
          snapshot.stats.push({ table: info.sqlName, loserBefore: lr, survivorBefore: null, after: { ...lr, athleteId: s.id } });
        } else {
          // Both have it: apply the admin's choice. Delete the loser's row first (primary key would clash).
          const final = resolveRow(info, sr, lr, given.get(`${info.sqlName}::${rowKey(info, lr)}`)!);
          await tx.delete(info.table).where(rowWhere(info, l.id, lr));
          if (final !== sr) {
            const data: Row = { ...final };
            delete data.athleteId;
            for (const c of info.keyColumns) delete data[c];
            if (Object.keys(data).length > 0) {
              await tx.update(info.table).set(data as never).where(rowWhere(info, s.id, sr));
            }
          }
          snapshot.stats.push({ table: info.sqlName, loserBefore: lr, survivorBefore: sr, after: { ...final, athleteId: s.id } });
        }
      }
    }

    // ---- 2. Roster spots (one per team) ----
    const survivorRoster = await tx.select().from(rosterEntry).where(eq(rosterEntry.athleteId, s.id));
    const loserRoster = await tx.select().from(rosterEntry).where(eq(rosterEntry.athleteId, l.id));
    const survivorByTeam = new Map(survivorRoster.map((r) => [r.teamId, r]));
    for (const lr of loserRoster) {
      const sr = survivorByTeam.get(lr.teamId);
      snapshot.roster.push({ loserBefore: { ...lr }, survivorBefore: sr ? { ...sr } : null });
      if (!sr) {
        await tx.update(rosterEntry).set({ athleteId: s.id }).where(and(eq(rosterEntry.athleteId, l.id), eq(rosterEntry.teamId, lr.teamId)));
      } else {
        // Same team twice: keep the survivor's spot, fill gaps from the loser's.
        await tx
          .update(rosterEntry)
          .set({ jerseyNumber: sr.jerseyNumber ?? lr.jerseyNumber, isGoalie: sr.isGoalie || lr.isGoalie })
          .where(and(eq(rosterEntry.athleteId, s.id), eq(rosterEntry.teamId, lr.teamId)));
        await tx.delete(rosterEntry).where(and(eq(rosterEntry.athleteId, l.id), eq(rosterEntry.teamId, lr.teamId)));
      }
    }

    // ---- 3. Live-tracking taps (game_event) ----
    const events = await tx.select({ id: gameEvent.id }).from(gameEvent).where(eq(gameEvent.athleteId, l.id));
    snapshot.eventIds = events.map((e) => e.id);
    if (snapshot.eventIds.length > 0) {
      await tx.update(gameEvent).set({ athleteId: s.id }).where(eq(gameEvent.athleteId, l.id));
    }

    // ---- 4. Nicknames (skip ones the survivor already has) ----
    const survivorNicks = await tx.select().from(athleteNickname).where(eq(athleteNickname.athleteId, s.id));
    const loserNicks = await tx.select().from(athleteNickname).where(eq(athleteNickname.athleteId, l.id));
    const have = new Set(survivorNicks.map((n) => n.nickname.trim().toLowerCase()));
    let nextPosition = survivorNicks.reduce((m, n) => Math.max(m, n.position), -1) + 1;
    for (const n of loserNicks) {
      snapshot.nicknames.loserBefore.push({ ...n });
      if (have.has(n.nickname.trim().toLowerCase())) {
        await tx.delete(athleteNickname).where(eq(athleteNickname.id, n.id));
      } else {
        await tx.update(athleteNickname).set({ athleteId: s.id, position: nextPosition++ }).where(eq(athleteNickname.id, n.id));
      }
    }

    // ---- 5. Profile fields: keep the survivor's, fill gaps from the loser, hidden wins ----
    await tx
      .update(athlete)
      .set({
        classYear: s.classYear ?? l.classYear,
        grade: s.grade ?? l.grade,
        avatarUrl: s.avatarUrl ?? l.avatarUrl,
        bannerDesktopUrl: s.bannerDesktopUrl ?? l.bannerDesktopUrl,
        bannerMobileUrl: s.bannerMobileUrl ?? l.bannerMobileUrl,
        isHidden: s.isHidden || l.isHidden, // privacy wins
      })
      .where(eq(athlete.id, s.id));

    // ---- 6. Delete the loser, then log it ----
    await tx.delete(athlete).where(eq(athlete.id, l.id));
    const [log] = await tx
      .insert(mergeLog)
      .values({
        survivorId: s.id,
        loserId: l.id,
        survivorName: `${s.firstName} ${s.lastName}`,
        loserName: `${l.firstName} ${l.lastName}`,
        snapshot: snapshot as unknown as Record<string, unknown>,
        ipAddress: input.ipAddress,
      })
      .returning({ id: mergeLog.id });
    await tx.insert(contributionRecord).values({
      gameId: null,
      contributorName: "admin",
      action: "edit",
      resource: `merge:${l.id}->${s.id}`,
      ipAddress: input.ipAddress,
    });
    return { mergeId: log!.id, survivorId: s.id, loserId: l.id };
  });

  revalidateAthlete(result.survivorId, result.loserId);
  return { mergeId: result.mergeId };
}

function revalidateAthlete(...ids: string[]): void {
  for (const id of ids) safeRevalidatePath(`/athlete/${id}`);
  safeRevalidatePath("/alumni");
}

// ---------------------------------------------------------------- undo

/** Two rows are "the same" when every field matches (key order does not matter). */
function sameRow(a: Row, b: Row): boolean {
  const norm = (r: Row) => JSON.stringify(Object.entries(r).sort(([x], [y]) => x.localeCompare(y)));
  return norm(a) === norm(b);
}

export async function undoMerge(mergeId: string, ipAddress: string): Promise<{ survivorId: string; loserId: string }> {
  const result = await db.transaction(async (tx) => {
    const [log] = await tx.select().from(mergeLog).where(eq(mergeLog.id, mergeId)).for("update").limit(1);
    if (!log) throw new RecordNotFoundError("Merge");
    if (log.undoneAt) throw new UndoBlockedError("This merge was already undone");
    const snap = log.snapshot as unknown as Snapshot;

    const [survivor] = await tx.select().from(athlete).where(eq(athlete.id, log.survivorId)).limit(1);
    if (!survivor) throw new UndoBlockedError("The kept athlete no longer exists");
    const [clash] = await tx.select({ id: athlete.id }).from(athlete).where(eq(athlete.id, log.loserId)).limit(1);
    if (clash) throw new UndoBlockedError("This athlete already exists again");

    // Refuse if the kept athlete's stats changed after the merge: undoing could erase that later work.
    const byTable = new Map(STAT_TABLES.map((t) => [t.sqlName, t]));
    for (const entry of snap.stats) {
      const info = byTable.get(entry.table)!;
      const [current] = (await tx.select().from(info.table).where(rowWhere(info, log.survivorId, entry.after))) as Row[];
      if (!current || !sameRow(current, entry.after)) {
        throw new UndoBlockedError("Stats were edited after the merge, so it can't be undone automatically");
      }
    }

    // Bring the removed athlete back first (everything else points at it).
    await tx.insert(athlete).values(snap.loserAthlete as never);
    const sb = snap.survivorBefore;
    await tx
      .update(athlete)
      .set({
        classYear: sb.classYear as number | null,
        grade: sb.grade as number | null,
        avatarUrl: sb.avatarUrl as string | null,
        bannerDesktopUrl: sb.bannerDesktopUrl as string | null,
        bannerMobileUrl: sb.bannerMobileUrl as string | null,
        isHidden: sb.isHidden as boolean,
      })
      .where(eq(athlete.id, log.survivorId));

    // Stats: remove whatever the survivor holds at that key now, put the originals back.
    for (const entry of snap.stats) {
      const info = byTable.get(entry.table)!;
      await tx.delete(info.table).where(rowWhere(info, log.survivorId, entry.after));
      if (entry.survivorBefore) await tx.insert(info.table).values(entry.survivorBefore as never);
      await tx.insert(info.table).values(entry.loserBefore as never);
    }

    // Roster spots.
    for (const r of snap.roster) {
      const teamId = r.loserBefore.teamId as string;
      if (r.survivorBefore) {
        await tx
          .update(rosterEntry)
          .set({ jerseyNumber: r.survivorBefore.jerseyNumber as number | null, isGoalie: r.survivorBefore.isGoalie as boolean })
          .where(and(eq(rosterEntry.athleteId, log.survivorId), eq(rosterEntry.teamId, teamId)));
      } else {
        await tx.delete(rosterEntry).where(and(eq(rosterEntry.athleteId, log.survivorId), eq(rosterEntry.teamId, teamId)));
      }
      await tx.insert(rosterEntry).values(r.loserBefore as never);
    }

    // Live-tracking taps.
    if (snap.eventIds.length > 0) {
      await tx.update(gameEvent).set({ athleteId: log.loserId }).where(inArray(gameEvent.id, snap.eventIds));
    }

    // Nicknames: delete the moved copies, reinsert the originals.
    if (snap.nicknames.loserBefore.length > 0) {
      await tx.delete(athleteNickname).where(inArray(athleteNickname.id, snap.nicknames.loserBefore.map((n) => n.id as string)));
      await tx.insert(athleteNickname).values(snap.nicknames.loserBefore as never);
    }

    await tx.update(mergeLog).set({ undoneAt: new Date() }).where(eq(mergeLog.id, log.id));
    await tx.insert(contributionRecord).values({
      gameId: null,
      contributorName: "admin",
      action: "edit",
      resource: `unmerge:${log.loserId}<-${log.survivorId}`,
      ipAddress,
    });
    return { survivorId: log.survivorId, loserId: log.loserId };
  });

  revalidateAthlete(result.survivorId, result.loserId);
  return result;
}

/** Merges (newest first) where this athlete was the one kept - for the "Merge history" section. */
export async function getMergeHistory(survivorId: string) {
  return db.select().from(mergeLog).where(eq(mergeLog.survivorId, survivorId)).orderBy(desc(mergeLog.createdAt)).limit(10);
}
