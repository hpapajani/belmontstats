import {
  integer,
  numeric,
  pgEnum,
  pgTable,
  text,
  unique,
  uuid,
} from "drizzle-orm/pg-core";
import { athlete } from "../athlete";
import { game } from "../game";

export const trackResultTypeEnum = pgEnum("track_result_type", [
  "time",
  "distance",
]);

/**
 * One row per athlete-per-event-per-game — an athlete can compete in
 * multiple events in one meet (schema/design-notes.md).
 */
export const gameStatTrackField = pgTable(
  "game_stat_track_field",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    gameId: uuid("game_id")
      .notNull()
      .references(() => game.id),
    athleteId: uuid("athlete_id")
      .notNull()
      .references(() => athlete.id),
    eventName: text("event_name").notNull(),
    resultType: trackResultTypeEnum("result_type").notNull(),
    resultValue: numeric("result_value", { mode: "number" }).notNull(),
    place: integer("place"),
  },
  (table) => [unique().on(table.gameId, table.athleteId, table.eventName)],
);
