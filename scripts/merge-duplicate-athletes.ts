/**
 * One-time cleanup for the live duplicate-Athlete bug found 2026-09-22
 * (fixed at the root in lib/db/backfill-review.ts's findConfidentMatch()/
 * addAllLooksFine() — this script only repairs data created before that
 * fix, via the admin resolving the same pending backfill name for two
 * different sports one-at-a-time, with no search/reuse check at the time).
 *
 * For each (keepId, dropId) pair: reassigns every `roster_entry` and
 * per-sport `game_stat_*` row referencing dropId to keepId instead, then
 * deletes the now-orphaned drop Athlete row. Every reassignment is a
 * foreign-key UPDATE, never a delete of roster/result data — row counts
 * for roster_entry and every game_stat_* table are identical before and
 * after (only the athlete_id column value moves); only the athlete table
 * shrinks, by exactly the number of pairs merged. `contribution_record`
 * is left untouched — it's an immutable audit log, and rewriting a
 * historical record's actor id would falsify history, not fix it.
 *
 * Explicit pairs only — this does not auto-detect or auto-merge
 * duplicates; whoever runs it pastes in verified (keepId, dropId) pairs
 * found by inspection (e.g. tests/../scratch-find-dup-athletes queries).
 *
 * Run with: npx tsx --env-file=.env scripts/merge-duplicate-athletes.ts
 */
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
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

const STAT_TABLES = [
  gameStatCrossCountry,
  gameStatDiamond,
  gameStatGolf,
  gameStatInvasion,
  gameStatRugby,
  gameStatTennis,
  gameStatTrackField,
  gameStatVolleyball,
  gameStatWrestling,
];

/** Verified via direct inspection (scratch query, 2026-09-22) — each pair is the same real person, matching name + classYear, split across two sports. */
const PAIRS: { name: string; keepId: string; dropId: string }[] = [
  {
    name: "Isaac Weng",
    keepId: "cc6515c4-d65c-466e-828d-f8fceb3f4955",
    dropId: "6890c25e-a054-4b3d-842c-c7d5f89373d9",
  },
  {
    name: "Ishaan Kanagaraj",
    keepId: "fc6a539d-f6df-4d2b-835e-147dcdb02a7b",
    dropId: "09221034-1fbf-4d8e-bb00-4d660e7dd36d",
  },
  {
    name: "Ali Masoud",
    keepId: "b716b549-1e2d-4f98-aaaf-d71aa109cc4f",
    dropId: "219e5e0d-f259-46a4-9459-34504e8d9ca8",
  },
  {
    name: "Kenji Hird",
    keepId: "eabb9142-333f-4d15-9230-1f1359108221",
    dropId: "32218283-7d6e-494b-9aff-44dc6387bb4a",
  },
  {
    name: "Dillan Wimalaratne",
    keepId: "6f03b94d-9712-4fe5-9349-7fd73b97419e",
    dropId: "950929d0-c1f8-4c8d-b944-f679f8751d32",
  },
];

async function mergePair(keepId: string, dropId: string): Promise<void> {
  await db.transaction(async (tx) => {
    await tx
      .update(rosterEntry)
      .set({ athleteId: keepId })
      .where(eq(rosterEntry.athleteId, dropId));
    for (const statTable of STAT_TABLES) {
      await tx
        .update(statTable)
        .set({ athleteId: keepId })
        .where(eq(statTable.athleteId, dropId));
    }
    await tx.delete(athlete).where(eq(athlete.id, dropId));
  });
}

async function main() {
  for (const pair of PAIRS) {
    await mergePair(pair.keepId, pair.dropId);
    console.log(`Merged ${pair.name}: ${pair.dropId} -> ${pair.keepId}`);
  }
  console.log(`Done. Merged ${PAIRS.length} duplicate pair(s).`);
  process.exit(0);
}

main().catch((error) => {
  console.error("Duplicate-athlete merge failed:", error);
  process.exit(1);
});
