import { integer, pgTable, primaryKey, uuid } from "drizzle-orm/pg-core";
import { athlete } from "../athlete";
import { game } from "../game";

/**
 * basketball (boys and girls varsity).
 * Basketball used to share the soccer table (goals, assists, shots, saves), which
 * cannot hold points or rebounds, so it gets its own table.
 * Technical fouls, ejections and shot locations live in game_event only.
 */
export const gameStatBasketball = pgTable(
  "game_stat_basketball",
  {
    gameId: uuid("game_id")
      .notNull()
      .references(() => game.id),
    athleteId: uuid("athlete_id")
      .notNull()
      .references(() => athlete.id),
    points: integer("points").notNull().default(0),
    rebounds: integer("rebounds").notNull().default(0),
    assists: integer("assists").notNull().default(0),
    steals: integer("steals").notNull().default(0),
    blocks: integer("blocks").notNull().default(0),
    turnovers: integer("turnovers").notNull().default(0),
    /** Personal fouls plus flagrant fouls. */
    fouls: integer("fouls").notNull().default(0),
  },
  (table) => [primaryKey({ columns: [table.gameId, table.athleteId] })],
);
