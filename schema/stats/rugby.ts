import { integer, pgTable, primaryKey, uuid } from "drizzle-orm/pg-core";
import { athlete } from "../athlete";
import { game } from "../game";

/** rugby — flat-numeric shape, same pattern as invasion/volleyball/diamond. */
export const gameStatRugby = pgTable(
  "game_stat_rugby",
  {
    gameId: uuid("game_id")
      .notNull()
      .references(() => game.id),
    athleteId: uuid("athlete_id")
      .notNull()
      .references(() => athlete.id),
    tries: integer("tries").notNull().default(0),
    conversions: integer("conversions").notNull().default(0),
    penaltyGoals: integer("penalty_goals").notNull().default(0),
  },
  (table) => [primaryKey({ columns: [table.gameId, table.athleteId] })],
);
