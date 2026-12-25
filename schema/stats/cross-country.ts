import {
  integer,
  numeric,
  pgTable,
  primaryKey,
  uuid,
} from "drizzle-orm/pg-core";
import { athlete } from "../athlete";
import { game } from "../game";

export const gameStatCrossCountry = pgTable(
  "game_stat_cross_country",
  {
    gameId: uuid("game_id")
      .notNull()
      .references(() => game.id),
    athleteId: uuid("athlete_id")
      .notNull()
      .references(() => athlete.id),
    timeSeconds: numeric("time_seconds", { mode: "number" }).notNull(),
    place: integer("place"),
  },
  (table) => [primaryKey({ columns: [table.gameId, table.athleteId] })],
);
