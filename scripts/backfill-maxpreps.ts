/**
 * One-time/on-demand historical backfill CLI entry point (T078). All
 * business logic lives in lib/scraper/maxpreps-backfill.ts (testable via
 * a fake ExternalScheduleSource, mirrors sync.ts's pattern) — this file
 * just runs it and prints the end-of-run summary (`docs/v2/
 * v2-ceo-review.md` Section 8A).
 *
 * Depends on scripts/seed-2025-26-season-teams.ts (T077) having already
 * created the 2025-26 Team rows this attaches games to, and Phase 8's
 * real MaxPreps URLs being resolved in config/school.config.ts.
 *
 * Not part of the ongoing sync schedule (FR-015) — run manually, any
 * time, safe to re-run (dedups on (team, date, opponent), FR-026).
 * Admin overhaul: INCREMENTAL. The first run (no sync_run log row) does the
 * full history; later runs only look at events since the last successful run.
 *
 * Run with: node --env-file=.env --import tsx scripts/backfill-maxpreps.ts
 */
import { runIncrementalBackfill } from "../lib/scraper/maxpreps-backfill";

async function main() {
  const { summaries, totals } = await runIncrementalBackfill(undefined, 30 * 60 * 1000); // incremental: only events since the last logged run

  for (const s of summaries) {
    if (s.failed) {
      console.error(`FAILED: ${s.gender} ${s.sport}: ${s.failureReason}`);
    } else {
      console.log(
        `${s.gender} ${s.sport}: ${s.inserted} inserted, ${s.skippedDuplicate} already existed, ${s.skippedNoScore} had no reported score`,
      );
    }
  }

  console.log("\n=== MaxPreps backfill summary ===");
  console.log(`Teams processed: ${summaries.length}`);
  console.log(`Games inserted: ${totals.inserted}`);
  console.log(`Already existed (skipped): ${totals.skippedDuplicate}`);
  console.log(`No reported score (skipped): ${totals.skippedNoScore}`);
  console.log(`Teams that failed: ${totals.failedTeams}`);

  process.exit(totals.failedTeams > 0 ? 1 : 0);
}

main().catch((error) => {
  console.error("Backfill script failed:", error);
  process.exit(1);
});
