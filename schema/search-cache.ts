import { pgTable, text, timestamp } from "drizzle-orm/pg-core";

/**
 * Postgres-backed cache for the AI question-answering fallback summary
 * (003-v3-roadmap/search-architecture) — reuses `rate_limit_bucket`'s
 * proven pattern (a table in the same DB, atomic upsert) rather than an
 * in-memory cache, which would not survive Vercel's stateless serverless
 * invocations. A single row today (`key: "season-summary"`), keyed for
 * future scopes.
 */
export const searchCache = pgTable("search_cache", {
  key: text("key").primaryKey(),
  content: text("content").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});
