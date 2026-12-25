import { and, lt, ne } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { contributionRecord, mergeLog, rateLimitBucket } from "@/schema";

/**
 * Daily cleanup of data we promised (on the privacy page) not to keep forever.
 * The daily cron job calls this just before the schedule sync.
 *
 *  1. rate_limit_bucket: the "key" column contains a visitor's IP address
 *     (for example "search:203.0.113.5"). These counters only matter for a
 *     minute or so, so rows whose time window began more than 2 days ago are deleted.
 *  2. contribution_record.ip_address and merge_log.ip_address: the crew/admin
 *     IP is kept for one year, then blanked. The column is NOT NULL (it can never
 *     be empty), so we overwrite the value with the word "removed" instead of
 *     setting it to null. The rest of the row (who/what/when) stays as an audit trail.
 *
 * Safe to run any number of times: running it twice does nothing extra.
 * (It is a plain function, like a Python function that returns a dict of counts.)
 */

/** Rate-limit counters older than this many days are deleted. */
export const RATE_LIMIT_KEEP_DAYS = 2;
/** Crew/admin IP addresses older than this many days are overwritten. */
export const IP_KEEP_DAYS = 365;
/** What we write in place of an expired IP address. */
export const REMOVED_IP = "removed";

export interface RetentionResult {
  rateLimitRowsDeleted: number;
  contributionIpsRemoved: number;
  mergeLogIpsRemoved: number;
}

/** A moment `days` days before now, as a Date. */
function daysAgo(days: number, now: Date): Date {
  return new Date(now.getTime() - days * 24 * 60 * 60 * 1000);
}

/**
 * Runs all three cleanup jobs and returns how many rows each one changed.
 * `now` can be passed in by tests; the cron job uses the real current time.
 */
export async function runRetentionCleanup(
  now: Date = new Date(),
): Promise<RetentionResult> {
  // 1. Delete old rate-limit counters. `.returning()` gives back the deleted
  //    rows, which is how we count them.
  const deletedBuckets = await db
    .delete(rateLimitBucket)
    .where(lt(rateLimitBucket.windowStart, daysAgo(RATE_LIMIT_KEEP_DAYS, now)))
    .returning({ key: rateLimitBucket.key });

  // 2. Blank crew IPs older than a year. The `ne(..., "removed")` part skips
  //    rows already cleaned, so the returned count is only the NEW changes.
  const oneYearAgo = daysAgo(IP_KEEP_DAYS, now);
  const cleanedContributions = await db
    .update(contributionRecord)
    .set({ ipAddress: REMOVED_IP })
    .where(
      and(
        lt(contributionRecord.createdAt, oneYearAgo),
        ne(contributionRecord.ipAddress, REMOVED_IP),
      ),
    )
    .returning({ id: contributionRecord.id });

  // 3. Same for the athlete-merge history.
  const cleanedMerges = await db
    .update(mergeLog)
    .set({ ipAddress: REMOVED_IP })
    .where(
      and(lt(mergeLog.createdAt, oneYearAgo), ne(mergeLog.ipAddress, REMOVED_IP)),
    )
    .returning({ id: mergeLog.id });

  return {
    rateLimitRowsDeleted: deletedBuckets.length,
    contributionIpsRemoved: cleanedContributions.length,
    mergeLogIpsRemoved: cleanedMerges.length,
  };
}
