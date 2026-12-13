import {
  integer,
  pgTable,
  primaryKey,
  text,
  timestamp,
} from "drizzle-orm/pg-core";

/**
 * Fixed-window rate-limit counters, stored in the same Postgres DB the
 * rest of the app already uses — chosen over a separate Redis instance
 * (2026-09-07 founder direction superseding research.md #3's original
 * Redis decision) to avoid provisioning a third-party service. A single
 * atomic upsert (`assertNotRateLimited`, lib/auth/rate-limit.ts) keeps
 * this correct across Vercel's stateless serverless invocations, the same
 * property Redis was originally chosen for.
 */
export const rateLimitBucket = pgTable(
  "rate_limit_bucket",
  {
    /** `${scope}:${identifier}`, e.g. "admin-login:203.0.113.4". */
    key: text("key").notNull(),
    windowStart: timestamp("window_start", { withTimezone: true }).notNull(),
    count: integer("count").notNull().default(0),
  },
  (table) => [primaryKey({ columns: [table.key, table.windowStart] })],
);
