/**
 * Seed & backfill script for Fall 2026 season (Release 1.3 alpha / 1.0).
 * Ensures Fall 2026 Season and Teams exist, runs the schedule scanner
 * across all configured sports, and verifies zero duplicate games.
 *
 * Idempotent: safe to run multiple times.
 * Run with: npx tsx --env-file=.env scripts/seed-2026-fall.ts
 */
import { and, eq, inArray } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { game, season, team } from "../schema";
import type { Gender, SportName } from "../config/school.config";
import { syncAllSchedules } from "../lib/scraper/sync";

if (!process.env.DATABASE_URL) {
  throw new Error("DATABASE_URL environment variable is required");
}
const db = drizzle(postgres(process.env.DATABASE_URL));

const FALL_2026_SEASON = {
  label: "Fall 2026",
  seasonType: "fall" as const,
  startDate: "2026-08-15",
  endDate: "2026-11-30",
};

interface TeamOffering {
  sport: SportName;
  gender: Gender;
}

const FALL_TEAMS: TeamOffering[] = [
  { sport: "cross_country", gender: "boys" },
  { sport: "cross_country", gender: "girls" },
  { sport: "soccer", gender: "boys" },
  { sport: "soccer", gender: "girls" },
  { sport: "volleyball", gender: "girls" },
  { sport: "field_hockey", gender: "girls" },
];

async function ensureFall2026Season(): Promise<string> {
  const existing = await db
    .select({ id: season.id })
    .from(season)
    .where(
      and(
        eq(season.label, FALL_2026_SEASON.label),
        eq(season.seasonType, FALL_2026_SEASON.seasonType),
      ),
    )
    .limit(1);

  if (existing[0]) {
    return existing[0].id;
  }

  const [row] = await db
    .insert(season)
    .values(FALL_2026_SEASON)
    .returning({ id: season.id });

  return row!.id;
}

async function ensureFallTeams(seasonId: string): Promise<{ created: number; existing: number }> {
  let created = 0;
  let existingCount = 0;

  for (const offering of FALL_TEAMS) {
    const existing = await db
      .select({ id: team.id })
      .from(team)
      .where(
        and(
          eq(team.sport, offering.sport),
          eq(team.gender, offering.gender),
          eq(team.seasonId, seasonId),
        ),
      )
      .limit(1);

    if (existing[0]) {
      existingCount++;
    } else {
      await db.insert(team).values({
        sport: offering.sport,
        gender: offering.gender,
        seasonId,
      });
      created++;
    }
  }

  return { created, existing: existingCount };
}

async function deduplicateGames(seasonId: string): Promise<number> {
  // Get all teams in Fall 2026
  const teams = await db
    .select({ id: team.id })
    .from(team)
    .where(eq(team.seasonId, seasonId));

  const teamIds = teams.map((t) => t.id);
  if (teamIds.length === 0) return 0;

  const games = await db
    .select()
    .from(game)
    .where(inArray(game.teamId, teamIds));

  const seen = new Map<string, string>(); // key -> canonical game id
  const duplicateIdsToDelete: string[] = [];

  for (const g of games) {
    const key = `${g.teamId}:${g.date}:${g.opponent.trim().toLowerCase()}`;
    if (seen.has(key)) {
      duplicateIdsToDelete.push(g.id);
    } else {
      seen.set(key, g.id);
    }
  }

  if (duplicateIdsToDelete.length > 0) {
    await db.delete(game).where(inArray(game.id, duplicateIdsToDelete));
  }

  return duplicateIdsToDelete.length;
}

export async function runFall2026Backfill() {
  console.log("=== Fall 2026 Schedule Backfill & Scan ===");

  const seasonId = await ensureFall2026Season();
  console.log(`Season ensured: Fall 2026 (${seasonId})`);

  const teamResults = await ensureFallTeams(seasonId);
  console.log(
    `Teams: ${teamResults.created} created, ${teamResults.existing} already existed.`,
  );

  console.log("Running schedule scan for all sports...");
  const syncSummary = await syncAllSchedules();
  console.log(
    `Schedule scan complete: ${syncSummary.teamsProcessed} teams processed, ${syncSummary.gamesProcessed} games synced.`,
  );

  const duplicatesRemoved = await deduplicateGames(seasonId);
  console.log(`Deduplication pass: ${duplicatesRemoved} duplicate game(s) removed.`);

  console.log("=== Backfill Complete ===");
  return {
    seasonId,
    teamsCreated: teamResults.created,
    gamesProcessed: syncSummary.gamesProcessed,
    duplicatesRemoved,
  };
}

async function main() {
  await runFall2026Backfill();
  process.exit(0);
}

if (process.argv[1]?.endsWith("seed-2026-fall.ts")) {
  main().catch((err) => {
    console.error("Backfill failed:", err);
    process.exit(1);
  });
}
