import { pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";

/**
 * Admin overhaul: a log with one row per sync or backfill run. It powers the
 * Sync page ("last run", "result", status) and tells the incremental backfill
 * where to start (the newest successful run). Like a Python list of dicts you
 * only ever append to.
 *
 * `source` is plain text (not the sync_source enum) because it also holds
 * sources the lock table does not know about: "maxpreps_schedule" and
 * "maxpreps_backfill".
 */
export const syncRun = pgTable("sync_run", {
  id: uuid("id").primaryKey().defaultRandom(),
  source: text("source").notNull(),
  startedAt: timestamp("started_at", { withTimezone: true }).notNull().defaultNow(),
  finishedAt: timestamp("finished_at", { withTimezone: true }),
  /** "running" | "success" | "failed" */
  status: text("status").notNull().default("running"),
  /** Short human summary, e.g. "22 teams, 3 updated". */
  summary: text("summary"),
  error: text("error"),
});
