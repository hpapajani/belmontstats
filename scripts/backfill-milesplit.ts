/**
 * One-time/on-demand historical backfill CLI entry point (T082). All
 * business logic lives in lib/scraper/milesplit-backfill.ts — this file
 * just runs it and prints the end-of-run summary.
 *
 * Depends on scripts/seed-2025-26-season-teams.ts (T077) having already
 * created the 2025-26 Team rows this attaches games to, and Phase 8's
 * real MileSplit team URL being resolved in config/school.config.ts.
 *
 * Not part of the ongoing sync schedule (FR-015) — run manually, any
 * time, safe to re-run (dedups on (team, date, opponent), FR-026). Slow:
 * MileSplit's per-meet enumeration means dozens of paced requests per
 * team (research.md #2), unlike MaxPreps's one-request-per-team backfill.
 *
 * Run with: node --env-file=.env --import tsx scripts/backfill-milesplit.ts
 */
import { runMileSplitBackfill } from "../lib/scraper/milesplit-backfill";

async function main() {
  const { summaries } = await runMileSplitBackfill();

  let totalMeetsInserted = 0;
  let totalAthletesAttached = 0;
  let totalAthletesUnmatched = 0;
  let failedTeams = 0;

  for (const s of summaries) {
    if (s.failed) {
      console.error(`FAILED: ${s.gender} ${s.sport}: ${s.failureReason}`);
      failedTeams++;
    } else {
      console.log(
        `${s.gender} ${s.sport}: ${s.meetsInserted} meets inserted, ${s.meetsAlreadyExisted} already existed, ${s.athletesAttached} athlete results attached, ${s.athletesUnmatched} unmatched names`,
      );
      totalMeetsInserted += s.meetsInserted;
      totalAthletesAttached += s.athletesAttached;
      totalAthletesUnmatched += s.athletesUnmatched;
    }
  }

  console.log("\n=== MileSplit backfill summary ===");
  console.log(`Teams processed: ${summaries.length}`);
  console.log(`Meets inserted: ${totalMeetsInserted}`);
  console.log(`Athlete results attached: ${totalAthletesAttached}`);
  console.log(`Unmatched athlete names: ${totalAthletesUnmatched}`);
  console.log(`Teams that failed: ${failedTeams}`);

  process.exit(failedTeams > 0 ? 1 : 0);
}

main().catch((error) => {
  console.error("Backfill script failed:", error);
  process.exit(1);
});
