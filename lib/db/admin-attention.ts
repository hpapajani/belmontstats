import { and, eq, isNull, sql } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { game } from "@/schema";
import { todayIso } from "@/lib/game/effective-status";
import { listPendingAthletes } from "@/lib/db/backfill-review";
import { getRosterDashboard } from "@/lib/db/roster-admin";
import { getSourceRows } from "@/lib/scraper/sync-log";

/**
 * The numbers behind the nav badges (plan Q. 6, Q. 10). A badge is shown only when
 * its number is above zero, so a calm admin sees no badges at all.
 */
export interface AdminAttentionCounts {
  /** Games on today's date (school time zone). */
  gamesToday: number;
  /** Names in Match names that need a human look (no confident match). */
  namesNeedingReview: number;
  /** Current teams with no athletes yet. */
  teamsWithoutRosters: number;
  /** Working sources that are Failing or Stale (a source that is "Not set up" never counts). */
  failingSyncs: number;
}

export async function getAdminAttentionCounts(now: Date = new Date()): Promise<AdminAttentionCounts> {
  const [todayRows, pending, roster, sources] = await Promise.all([
    db
      .select({ n: sql<number>`count(*)::int` })
      .from(game)
      .where(and(eq(game.date, todayIso(now)), isNull(game.deletedAt))),
    listPendingAthletes(),
    getRosterDashboard(),
    getSourceRows(now),
  ]);
  return {
    gamesToday: todayRows[0]?.n ?? 0,
    namesNeedingReview: pending.filter((g) => g.confidence === "needsReview").length,
    teamsWithoutRosters: roster.needsRoster.length,
    failingSyncs: sources.filter((s) => s.status === "failing" || s.status === "stale").length,
  };
}
