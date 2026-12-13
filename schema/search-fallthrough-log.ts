import { boolean, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";

/**
 * AI-SEARCH-PLAN.md "The router grows from real traffic": one row per
 * question the code router could not match. `maskedText` has athlete,
 * opponent and team names replaced by placeholders before it is written
 * (null when masking was uncertain). No IP address, no history.
 */
export const searchFallthroughLog = pgTable("search_fallthrough_log", {
  id: uuid("id").primaryKey().defaultRandom(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  maskedText: text("masked_text"),
  /** Shape the classifier returned, or "none". */
  shape: text("shape").notNull(),
  declined: boolean("declined").notNull().default(false),
});
