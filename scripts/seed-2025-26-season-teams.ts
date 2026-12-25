/**
 * One-time seed script (T077, `docs/v2/v2-ceo-review.md` "Slice 3
 * sequencing gap" finding): inserts 2025-26-scoped Season/Team rows for
 * every backfill-target sport/gender combination, across all three
 * historical sources (MaxPreps, Athletic.net; SwimCloud was removed 2026-12-12). T006's
 * `seed-season-teams.ts` seeded *current*-season rows only — the
 * historical backfill scripts (Phases 9-11) need their own, separate
 * 2025-26 Team rows to attach games to, since a Team belongs to exactly
 * one Season. Broadened during `/speckit-plan`'s re-run to cover all 3
 * sources in one script, so US6 (Athletic.net) and US9 (SwimCloud) don't
 * need their own duplicate seeding tasks. Idempotent: re-running skips
 * any (sport, gender, seasonType) combination that already has a Team.
 *
 * Run with: node --env-file=.env scripts/seed-2025-26-season-teams.ts
 */
import { and, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { season, team } from "../schema";
import type { Gender, SportName } from "../config/school.config";

if (!process.env.DATABASE_URL) {
  throw new Error("DATABASE_URL environment variable is required");
}
const db = drizzle(postgres(process.env.DATABASE_URL));

type SeasonType = "fall" | "winter" | "spring";

interface TeamAssignment {
  sport: SportName;
  gender: Gender;
  seasonType: SeasonType;
}

const SEASON_LABELS: Record<SeasonType, string> = {
  fall: "Fall 2025",
  winter: "Winter 2025-26",
  spring: "Spring 2026",
};

/** Same FR-001 assignment as seed-season-teams.ts (T006), one school year back. */
const SEASON_DATES: Record<SeasonType, { start: string; end: string }> = {
  fall: { start: "2025-09-01", end: "2025-11-15" },
  winter: { start: "2025-11-16", end: "2026-02-28" },
  spring: { start: "2026-03-01", end: "2026-06-15" },
};

/** Identical to T006's ASSIGNMENTS — spec.md FR-001's exact assignment, one school year back. */
const ASSIGNMENTS: TeamAssignment[] = [
  // Fall
  { sport: "cross_country", gender: "boys", seasonType: "fall" },
  { sport: "cross_country", gender: "girls", seasonType: "fall" },
  { sport: "soccer", gender: "boys", seasonType: "fall" },
  { sport: "soccer", gender: "girls", seasonType: "fall" },
  { sport: "volleyball", gender: "girls", seasonType: "fall" },
  { sport: "field_hockey", gender: "girls", seasonType: "fall" },
  // Winter
  { sport: "ice_hockey", gender: "boys", seasonType: "winter" },
  { sport: "ice_hockey", gender: "girls", seasonType: "winter" },
  { sport: "track", gender: "boys", seasonType: "winter" },
  { sport: "track", gender: "girls", seasonType: "winter" },
  { sport: "basketball", gender: "boys", seasonType: "winter" },
  { sport: "basketball", gender: "girls", seasonType: "winter" },
  // Spring
  { sport: "baseball", gender: "boys", seasonType: "spring" },
  { sport: "softball", gender: "girls", seasonType: "spring" },
  { sport: "lacrosse", gender: "boys", seasonType: "spring" },
  { sport: "lacrosse", gender: "girls", seasonType: "spring" },
  { sport: "tennis", gender: "boys", seasonType: "spring" },
  { sport: "tennis", gender: "girls", seasonType: "spring" },
  { sport: "rugby", gender: "boys", seasonType: "spring" },
  { sport: "rugby", gender: "girls", seasonType: "spring" },
  { sport: "outdoor_track", gender: "boys", seasonType: "spring" },
  { sport: "outdoor_track", gender: "girls", seasonType: "spring" },
  { sport: "volleyball", gender: "boys", seasonType: "spring" },
];

async function findOrCreateSeason(seasonType: SeasonType): Promise<string> {
  const label = SEASON_LABELS[seasonType];
  const existing = await db
    .select({ id: season.id })
    .from(season)
    .where(and(eq(season.label, label), eq(season.seasonType, seasonType)))
    .limit(1);
  if (existing[0]) {
    return existing[0].id;
  }
  const dates = SEASON_DATES[seasonType];
  const [row] = await db
    .insert(season)
    .values({
      label,
      startDate: dates.start,
      endDate: dates.end,
      seasonType,
    })
    .returning({ id: season.id });
  return row!.id;
}

async function seedTeam(
  assignment: TeamAssignment,
): Promise<"created" | "skipped"> {
  const seasonId = await findOrCreateSeason(assignment.seasonType);
  const existing = await db
    .select({ id: team.id })
    .from(team)
    .where(
      and(
        eq(team.sport, assignment.sport),
        eq(team.gender, assignment.gender),
        eq(team.seasonId, seasonId),
      ),
    )
    .limit(1);
  if (existing[0]) {
    return "skipped";
  }
  await db.insert(team).values({
    sport: assignment.sport,
    gender: assignment.gender,
    seasonId,
  });
  return "created";
}

async function main() {
  let created = 0;
  let skipped = 0;
  for (const assignment of ASSIGNMENTS) {
    const result = await seedTeam(assignment);
    if (result === "created") {
      created++;
    } else {
      skipped++;
    }
    console.log(
      `${result === "created" ? "Created" : "Skipped (exists)"}: ${assignment.gender} ${assignment.sport} (${assignment.seasonType} 2025-26)`,
    );
  }
  console.log(
    `\nDone: ${created} team(s) created, ${skipped} already existed. ${ASSIGNMENTS.length} total combinations.`,
  );
  process.exit(0);
}

main().catch((error) => {
  console.error("Seed script failed:", error);
  process.exit(1);
});
