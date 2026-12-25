import { integer, pgTable, primaryKey, uuid } from "drizzle-orm/pg-core";
import { athlete } from "../athlete";
import { game } from "../game";

export const gameStatGolf = pgTable(
  "game_stat_golf",
  {
    gameId: uuid("game_id")
      .notNull()
      .references(() => game.id),
    athleteId: uuid("athlete_id")
      .notNull()
      .references(() => athlete.id),
    strokes: integer("strokes").notNull(),
    parRelative: integer("par_relative").notNull(),
  },
  (table) => [primaryKey({ columns: [table.gameId, table.athleteId] })],
);
