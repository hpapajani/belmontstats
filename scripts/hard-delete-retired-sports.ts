/**
 * Migration 3 (T007, FR-039, FR-049): hard-deletes any existing wrestling/
 * golf/track_and_field Team -> Game -> RosterEntry rows (plus their stat
 * rows and contribution records), in FK-safe order. Confirmed no real
 * (non-preview/test) data exists for any of the three (spec.md
 * Assumptions) — this is a safety net for whatever preview/test rows may
 * exist, not a real-data migration. `track_and_field`'s rows are deleted,
 * not migrated to `"track"`/`"outdoor_track"` (research.md #6) — no
 * ambiguous indoor/outdoor attribution can be recovered after the fact.
 *
 * Idempotent: safe to re-run, becomes a no-op once the rows are gone.
 *
 * Run with: npm run migrate:retire-sports
 */
import { inArray } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import {
  contributionRecord,
  game,
  gameStatGolf,
  gameStatTrackField,
  gameStatWrestling,
  rosterEntry,
  team,
} from "../schema";

// Inlined DB client — see seed-season-teams.ts's comment: scripts/ runs
// under a plain TS runner outside Next's bundler, so it can't use the
// `@/*` alias `lib/db/client.ts` relies on internally.
if (!process.env.DATABASE_URL) {
  throw new Error("DATABASE_URL environment variable is required");
}
const db = drizzle(postgres(process.env.DATABASE_URL));

const RETIRED_SPORTS = ["wrestling", "golf", "track_and_field"] as const;

async function main() {
  const retiredTeams = await db
    .select({ id: team.id })
    .from(team)
    .where(inArray(team.sport, RETIRED_SPORTS));
  const teamIds = retiredTeams.map((t) => t.id);

  if (teamIds.length === 0) {
    console.log(
      "No wrestling/golf/track_and_field Team rows found — nothing to delete.",
    );
    process.exit(0);
  }

  const retiredGames = await db
    .select({ id: game.id })
    .from(game)
    .where(inArray(game.teamId, teamIds));
  const gameIds = retiredGames.map((g) => g.id);

  if (gameIds.length > 0) {
    await db
      .delete(contributionRecord)
      .where(inArray(contributionRecord.gameId, gameIds));
    await db.delete(gameStatWrestling).where(inArray(gameStatWrestling.gameId, gameIds));
    await db.delete(gameStatGolf).where(inArray(gameStatGolf.gameId, gameIds));
    await db
      .delete(gameStatTrackField)
      .where(inArray(gameStatTrackField.gameId, gameIds));
  }

  await db.delete(rosterEntry).where(inArray(rosterEntry.teamId, teamIds));
  await db.delete(game).where(inArray(game.teamId, teamIds));
  await db.delete(team).where(inArray(team.sport, RETIRED_SPORTS));

  console.log(
    `Deleted ${teamIds.length} Team row(s), ${gameIds.length} Game row(s), and their dependent rows (wrestling/golf/track_and_field).`,
  );
  process.exit(0);
}

main().catch((error) => {
  console.error("Hard-delete migration failed:", error);
  process.exit(1);
});
