import {
  integer,
  pgEnum,
  pgTable,
  primaryKey,
  uuid,
} from "drizzle-orm/pg-core";
import { athlete } from "../athlete";
import { game } from "../game";

export const matchResultEnum = pgEnum("match_result", ["win", "loss"]);

export const gameStatTennis = pgTable(
  "game_stat_tennis",
  {
    gameId: uuid("game_id")
      .notNull()
      .references(() => game.id),
    athleteId: uuid("athlete_id")
      .notNull()
      .references(() => athlete.id),
    setsWon: integer("sets_won").notNull().default(0),
    setsLost: integer("sets_lost").notNull().default(0),
    matchResult: matchResultEnum("match_result").notNull(),
  },
  (table) => [primaryKey({ columns: [table.gameId, table.athleteId] })],
);
