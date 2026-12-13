/**
 * Migration 2 (003-v3-roadmap/class-year-alumni-model, data-model.md,
 * research.md #3): one-time backfill of `athlete.class_year` for every
 * existing athlete that only has a raw `grade` stored. Assumes the
 * currently-stored `grade` reflects the 2025-26 school year (decided via
 * /speckit-clarify 2026-09-21 — there's no other reliable source for when
 * a given `grade` was actually recorded). Known, accepted limitation
 * (spec.md Assumptions): any athlete whose stored `grade` predates
 * 2025-26 gets an incorrectly inferred `classYear`.
 *
 * Formula: classYear = 2026 + (12 - grade), where 2026 is the 2025-26
 * school year's ending year (fixed — deliberately NOT derived from
 * today's real date, since the whole point is a fixed historical
 * assumption). This is the inverse of lib/athlete/grade.ts's
 * computeGrade(classYear, endingYear) => 12 - (classYear - endingYear).
 *
 * **Corrected from research.md #3's literal prose formula** ("currentYear(2026)
 * + (12 - grade) + 1"), which has an off-by-one error verified against
 * computeGrade()'s own tested logic: e.g. a stored grade=12 (senior in
 * 2025-26) must map to classYear=2026 so that computeGrade(2026, today)
 * correctly returns "alumni" once evaluated after the 2026 rollover —
 * research.md's literal formula would instead produce classYear=2027,
 * incorrectly keeping that athlete a senior for another year. Same class
 * of "catch and fix a stale research.md formula against the real,
 * already-tested code" precedent as this project's own T053 (gemini
 * model name) finding.
 *
 * Idempotent: only touches rows with `class_year IS NULL`, so it's a
 * no-op on athletes already migrated. Safe to re-run.
 *
 * Run with: npm run backfill:class-year
 */
import { and, isNull, isNotNull, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { athlete } from "../schema";

// Inlined DB client — see seed-season-teams.ts's comment: scripts/ runs
// under a plain TS runner outside Next's bundler, so it can't use the
// `@/*` alias `lib/db/client.ts` relies on internally.
if (!process.env.DATABASE_URL) {
  throw new Error("DATABASE_URL environment variable is required");
}
const db = drizzle(postgres(process.env.DATABASE_URL));

const SCHOOL_YEAR_2025_26_ENDING = 2026;

async function main() {
  const candidates = await db
    .select({ id: athlete.id, grade: athlete.grade })
    .from(athlete)
    .where(and(isNotNull(athlete.grade), isNull(athlete.classYear)));

  if (candidates.length === 0) {
    console.log("No athletes need a classYear backfill — nothing to do.");
    process.exit(0);
  }

  const result = await db
    .update(athlete)
    .set({
      classYear: sql`${SCHOOL_YEAR_2025_26_ENDING} + (12 - ${athlete.grade})`,
    })
    .where(and(isNotNull(athlete.grade), isNull(athlete.classYear)))
    .returning({ id: athlete.id });

  console.log(
    `Backfilled classYear for ${result.length} athlete(s) (of ${candidates.length} candidates found).`,
  );
  process.exit(0);
}

main().catch((error) => {
  console.error("classYear backfill failed:", error);
  process.exit(1);
});
