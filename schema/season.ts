import { date, pgEnum, pgTable, text, uuid } from "drizzle-orm/pg-core";

/**
 * NEW (FR-024, 002-full-season-data-rollout): explicit, queryable season
 * grouping — never inferred from start_date/end_date or parsed from
 * label (data-model.md Season).
 */
export const seasonTypeEnum = pgEnum("season_type", [
  "fall",
  "winter",
  "spring",
]);

export const season = pgTable("season", {
  id: uuid("id").primaryKey().defaultRandom(),
  label: text("label").notNull(),
  startDate: date("start_date").notNull(),
  endDate: date("end_date").notNull(),
  seasonType: seasonTypeEnum("season_type").notNull(),
});
