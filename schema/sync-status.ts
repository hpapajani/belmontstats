import { pgEnum, pgTable, timestamp } from "drizzle-orm/pg-core";

/**
 * NEW (research.md #1, 002-full-season-data-rollout): one row per external
 * stat source. `lockedAt` non-null while a sync is in progress (FR-046) —
 * acquired via a conditional `UPDATE ... WHERE locked_at IS NULL`.
 * `lastSuccessAt` drives FR-038's staleness banner.
 */
// "swimcloud" was removed 2026-12-12 (legal audit T2.10: swim & dive dropped).
export const syncSourceEnum = pgEnum("sync_source", ["athleticnet"]);

export const syncStatus = pgTable("sync_status", {
  source: syncSourceEnum("source").primaryKey(),
  lockedAt: timestamp("locked_at", { withTimezone: true }),
  lastSuccessAt: timestamp("last_success_at", { withTimezone: true }),
  lastAttemptAt: timestamp("last_attempt_at", { withTimezone: true }),
});
