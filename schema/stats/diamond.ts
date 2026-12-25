import { integer, pgTable, primaryKey, uuid } from "drizzle-orm/pg-core";
import { athlete } from "../athlete";
import { game } from "../game";

/** baseball, softball */
export const gameStatDiamond = pgTable(
  "game_stat_diamond",
  {
    gameId: uuid("game_id")
      .notNull()
      .references(() => game.id),
    athleteId: uuid("athlete_id")
      .notNull()
      .references(() => athlete.id),
    atBats: integer("at_bats").notNull().default(0),
    hits: integer("hits").notNull().default(0),
    runs: integer("runs").notNull().default(0),
    rbis: integer("rbis").notNull().default(0),
    walks: integer("walks").notNull().default(0),
    strikeouts: integer("strikeouts").notNull().default(0),
  },
  (table) => [primaryKey({ columns: [table.gameId, table.athleteId] })],
);
