import { integer, pgTable, primaryKey, uuid } from "drizzle-orm/pg-core";
import { athlete } from "../athlete";
import { game } from "../game";

export const gameStatVolleyball = pgTable(
  "game_stat_volleyball",
  {
    gameId: uuid("game_id")
      .notNull()
      .references(() => game.id),
    athleteId: uuid("athlete_id")
      .notNull()
      .references(() => athlete.id),
    kills: integer("kills").notNull().default(0),
    assists: integer("assists").notNull().default(0),
    digs: integer("digs").notNull().default(0),
    aces: integer("aces").notNull().default(0),
    blocks: integer("blocks").notNull().default(0),
  },
  (table) => [primaryKey({ columns: [table.gameId, table.athleteId] })],
);
