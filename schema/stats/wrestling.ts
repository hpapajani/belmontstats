import {
  integer,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  uuid,
} from "drizzle-orm/pg-core";
import { athlete } from "../athlete";
import { game } from "../game";

export const wrestlingResultEnum = pgEnum("wrestling_result", ["win", "loss"]);

export const gameStatWrestling = pgTable(
  "game_stat_wrestling",
  {
    gameId: uuid("game_id")
      .notNull()
      .references(() => game.id),
    athleteId: uuid("athlete_id")
      .notNull()
      .references(() => athlete.id),
    weightClass: integer("weight_class").notNull(),
    result: wrestlingResultEnum("result").notNull(),
    method: text("method"),
  },
  (table) => [primaryKey({ columns: [table.gameId, table.athleteId] })],
);
