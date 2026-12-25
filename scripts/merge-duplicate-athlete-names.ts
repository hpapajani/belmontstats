/**
 * General, automatic version of the one-time merge-duplicate-athletes.ts
 * cleanup (2026-09-22 duplicate-Athlete bug, root cause fixed in
 * lib/db/backfill-review.ts). That script needed a hand-curated, hardcoded
 * pair list; this one finds and merges every duplicate on its own, by
 * name alone (per explicit direction: two different real people sharing
 * one exact name is treated as impossible at this school's scale — every
 * name maps to exactly one person).
 *
 * For each group of 2+ Athlete rows sharing a normalized (trim + case-
 * insensitive) first/last name:
 *   - Picks a "keep" row (the one with the most RosterEntry rows, ties
 *     broken by id) and merges every other row in the group into it.
 *   - Reassigns each `roster_entry` row's athlete_id to `keep`. If keep
 *     already has an entry for that exact team (both profiles were
 *     separately added to the same team — a real possible duplicate
 *     shape, not just "different sport"), the redundant duplicate row is
 *     deleted instead of reassigned (keep's own entry for that team
 *     already covers it; no roster membership is lost).
 *   - Reassigns each per-sport `game_stat_*` row's athlete_id to `keep`.
 *     If keep already has a stat row for that exact game (both profiles
 *     each have a *result* entered for the same game — a genuine
 *     conflict, not a safe default), that row is left untouched and the
 *     whole pair is SKIPPED (not merged) rather than silently discarding
 *     either result — flagged in the report for manual review.
 *   - `contribution_record` is left untouched — immutable audit log,
 *     never rewritten.
 *   - Only deletes the merged-away Athlete row once every one of its
 *     roster_entry/game_stat_* rows has been resolved (reassigned or,
 *     for roster_entry, safely deleted as redundant) — never drops a row
 *     that still has real references, so this can never lose roster or
 *     result data.
 *
 * Prints a full report and asks for confirmation before writing anything,
 * unless run with --yes.
 *
 * Run with: npx tsx --env-file=.env scripts/merge-duplicate-athlete-names.ts [--yes]
 */
import { and, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import readline from "node:readline/promises";
import {
  athlete,
  rosterEntry,
  gameStatCrossCountry,
  gameStatDiamond,
  gameStatGolf,
  gameStatInvasion,
  gameStatRugby,
  gameStatTennis,
  gameStatTrackField,
  gameStatVolleyball,
  gameStatWrestling,
} from "../schema";

if (!process.env.DATABASE_URL) {
  throw new Error("DATABASE_URL environment variable is required");
}
const db = drizzle(postgres(process.env.DATABASE_URL));

/**
 * `eventBased: true` tables (track_field) key on
 * (gameId, athleteId, eventName) — an athlete can have several rows for
 * the same game (one per event) — so a real conflict there means the
 * *same event* on the same game, not just the same game. Every other
 * table has a plain (gameId, athleteId) composite PK, one row per athlete
 * per game.
 */
const STAT_TABLES = [
  {
    name: "game_stat_cross_country",
    table: gameStatCrossCountry,
    eventBased: false,
  },
  { name: "game_stat_diamond", table: gameStatDiamond, eventBased: false },
  { name: "game_stat_golf", table: gameStatGolf, eventBased: false },
  { name: "game_stat_invasion", table: gameStatInvasion, eventBased: false },
  { name: "game_stat_rugby", table: gameStatRugby, eventBased: false },
  { name: "game_stat_tennis", table: gameStatTennis, eventBased: false },
  {
    name: "game_stat_track_field",
    table: gameStatTrackField,
    eventBased: true,
  },
  {
    name: "game_stat_volleyball",
    table: gameStatVolleyball,
    eventBased: false,
  },
  { name: "game_stat_wrestling", table: gameStatWrestling, eventBased: false },
] as const;

function normalizeName(first: string, last: string): string {
  return `${first.trim().toLowerCase()} ${last.trim().toLowerCase()}`.replace(
    /\s+/g,
    " ",
  );
}

interface AthleteRow {
  id: string;
  firstName: string;
  lastName: string;
  classYear: number | null;
  grade: number | null;
}

async function main() {
  const allAthletes: AthleteRow[] = await db
    .select({
      id: athlete.id,
      firstName: athlete.firstName,
      lastName: athlete.lastName,
      classYear: athlete.classYear,
      grade: athlete.grade,
    })
    .from(athlete);

  const groups = new Map<string, AthleteRow[]>();
  for (const a of allAthletes) {
    const key = normalizeName(a.firstName, a.lastName);
    const list = groups.get(key) ?? [];
    list.push(a);
    groups.set(key, list);
  }
  const duplicateGroups = [...groups.values()].filter((g) => g.length > 1);

  if (duplicateGroups.length === 0) {
    console.log("No duplicate names found — nothing to do.");
    process.exit(0);
  }

  const rosterCounts = new Map<string, number>();
  for (const r of await db
    .select({ athleteId: rosterEntry.athleteId })
    .from(rosterEntry)) {
    rosterCounts.set(r.athleteId, (rosterCounts.get(r.athleteId) ?? 0) + 1);
  }

  console.log(`Found ${duplicateGroups.length} duplicate-name group(s):\n`);
  const plans: { keep: AthleteRow; drops: AthleteRow[] }[] = [];
  for (const group of duplicateGroups) {
    const sorted = [...group].sort((a, b) => {
      const countDiff =
        (rosterCounts.get(b.id) ?? 0) - (rosterCounts.get(a.id) ?? 0);
      return countDiff !== 0 ? countDiff : a.id.localeCompare(b.id);
    });
    const keep = sorted[0]!;
    const drops = sorted.slice(1);
    plans.push({ keep, drops });

    console.log(`${keep.firstName} ${keep.lastName}: ${group.length} rows`);
    console.log(
      `  keep:  ${keep.id} classYear=${keep.classYear} grade=${keep.grade}`,
    );
    for (const d of drops) {
      const mismatch =
        d.classYear !== keep.classYear ? "  ⚠ classYear differs from keep" : "";
      console.log(
        `  merge: ${d.id} classYear=${d.classYear} grade=${d.grade}${mismatch}`,
      );
    }
  }

  if (!process.argv.includes("--yes")) {
    const rl = readline.createInterface({
      input: process.stdin,
      output: process.stdout,
    });
    const answer = await rl.question(
      `\nMerge all ${duplicateGroups.length} group(s) above? (yes/no) `,
    );
    rl.close();
    if (answer.trim().toLowerCase() !== "yes") {
      console.log("Aborted — no changes made.");
      process.exit(0);
    }
  }

  let mergedCount = 0;
  let skippedCount = 0;
  for (const { keep, drops } of plans) {
    for (const drop of drops) {
      const conflict = await mergeOne(keep.id, drop.id);
      if (conflict) {
        console.log(
          `SKIPPED ${drop.firstName} ${drop.lastName} (${drop.id} -> ${keep.id}): ${conflict}`,
        );
        skippedCount++;
      } else {
        console.log(
          `Merged ${drop.firstName} ${drop.lastName}: ${drop.id} -> ${keep.id}`,
        );
        mergedCount++;
      }
    }
  }

  console.log(
    `\nDone. Merged ${mergedCount}, skipped ${skippedCount} (see above for why).`,
  );
  process.exit(0);
}

/** Thrown to deliberately abort a transaction on a real conflict, without treating it as a hard failure. */
class MergeConflictError extends Error {}

/** Returns a conflict-description string if this pair couldn't be safely merged, or null on success. */
async function mergeOne(
  keepId: string,
  dropId: string,
): Promise<string | null> {
  try {
    await db.transaction(async (tx) => {
      for (const { name, table, eventBased } of STAT_TABLES) {
        const dropRows = await tx
          .select()
          .from(table)
          .where(eq(table.athleteId, dropId));
        for (const row of dropRows) {
          // Event-based tables (track_field) can have
          // several rows per game — one per event — so the real conflict
          // key is (gameId, eventName), not gameId alone.
          const conflictWhere = eventBased
            ? and(
                eq(table.athleteId, keepId),
                eq(table.gameId, row.gameId),
                eq(table.eventName, (row as { eventName: string }).eventName),
              )
            : and(eq(table.athleteId, keepId), eq(table.gameId, row.gameId));
          const [existing] = await tx.select().from(table).where(conflictWhere);
          if (existing) {
            const eventDetail = eventBased
              ? ` (event "${(row as { eventName: string }).eventName}")`
              : "";
            throw new MergeConflictError(
              `both profiles have a ${name} result for game ${row.gameId}${eventDetail} — needs manual review`,
            );
          }
        }
      }
      for (const { table } of STAT_TABLES) {
        await tx
          .update(table)
          .set({ athleteId: keepId })
          .where(eq(table.athleteId, dropId));
      }

      const dropRosterRows = await tx
        .select()
        .from(rosterEntry)
        .where(eq(rosterEntry.athleteId, dropId));
      for (const row of dropRosterRows) {
        const [existing] = await tx
          .select()
          .from(rosterEntry)
          .where(
            and(
              eq(rosterEntry.athleteId, keepId),
              eq(rosterEntry.teamId, row.teamId),
            ),
          );
        if (existing) {
          await tx
            .delete(rosterEntry)
            .where(
              and(
                eq(rosterEntry.athleteId, dropId),
                eq(rosterEntry.teamId, row.teamId),
              ),
            );
        } else {
          await tx
            .update(rosterEntry)
            .set({ athleteId: keepId })
            .where(
              and(
                eq(rosterEntry.athleteId, dropId),
                eq(rosterEntry.teamId, row.teamId),
              ),
            );
        }
      }

      await tx.delete(athlete).where(eq(athlete.id, dropId));
    });
    return null;
  } catch (error) {
    if (error instanceof MergeConflictError) {
      return error.message;
    }
    throw error;
  }
}

main().catch((error) => {
  console.error("Duplicate-name merge failed:", error);
  process.exit(1);
});
