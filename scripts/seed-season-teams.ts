/**
 * One-time seed script (T006, FR-001, FR-009, FR-010): inserts the
 * Season/Team rows for every one of Belmont's confirmed fall/winter/
 * spring sport/gender combinations (spec.md FR-001's exact assignment —
 * note swimming and volleyball split season by gender, not just by
 * sport). Idempotent: re-running skips any (sport, gender, seasonType)
 * combination that already has a Team.
 *
 * Depends on config/school.config.ts's SportName additions (T003/T004)
 * already being deployed — Rugby/Track/Outdoor Track aren't valid
 * `team.sport` values until then.
 *
 * Run with: node --env-file=.env scripts/seed-season-teams.ts
 */
import { and, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { season, syncStatus, team } from "../schema";
import type { Gender, SportName } from "../config/school.config";

// Inlined rather than importing lib/db/client.ts: that module (and the
// rest of app code) uses the `@/*` tsconfig path alias, which Next.js's
// bundler resolves but a plain `node` process running this standalone
// script does not. Scripts run under `tsx` (a dev-only exception to
// plan.md's "no new dependency" claim, approved mid-implementation —
// see git history) but still import schema/config by relative path for
// consistency with the other scripts in this directory.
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
  fall: "Fall 2026",
  winter: "Winter 2026-27",
  spring: "Spring 2027",
};

/** (start, end) per season, current school year — adjust per rollover. */
const SEASON_DATES: Record<SeasonType, { start: string; end: string }> = {
  fall: { start: "2026-09-01", end: "2026-11-15" },
  winter: { start: "2026-11-16", end: "2027-02-28" },
  spring: { start: "2027-03-01", end: "2027-06-15" },
};

/**
 * spec.md FR-001's exact assignment. Note: swimming is fall for girls but
 * winter for boys, and volleyball is fall for girls but spring for boys —
 * season assignment differs by gender within the same sport, so this
 * can't be derived from schoolConfig.sports' flat `genders` array.
 */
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

async function seedTeam(assignment: TeamAssignment): Promise<"created" | "skipped"> {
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

/** T005's other seed step: sync_status fixed row (Athletic.net only since swim & dive was removed), starting unlocked/never-synced. */
async function seedSyncStatus(): Promise<void> {
  await db
    .insert(syncStatus)
    .values([{ source: "athleticnet" }]) // swimcloud removed 2026-12-12 (audit T2.10)
    .onConflictDoNothing();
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
      `${result === "created" ? "Created" : "Skipped (exists)"}: ${assignment.gender} ${assignment.sport} (${assignment.seasonType})`,
    );
  }
  await seedSyncStatus();
  console.log(
    `\nDone: ${created} team(s) created, ${skipped} already existed. ${ASSIGNMENTS.length} total combinations. sync_status rows ensured.`,
  );
  process.exit(0);
}

main().catch((error) => {
  console.error("Seed script failed:", error);
  process.exit(1);
});
