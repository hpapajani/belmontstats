import { integer, pgTable, primaryKey, uuid } from "drizzle-orm/pg-core";
import { athlete } from "../athlete";
import { game } from "../game";

/** soccer, field_hockey, lacrosse, ice_hockey — see schema/design-notes.md */
export const gameStatInvasion = pgTable(
  "game_stat_invasion",
  {
    gameId: uuid("game_id")
      .notNull()
      .references(() => game.id),
    athleteId: uuid("athlete_id")
      .notNull()
      .references(() => athlete.id),
    goals: integer("goals").notNull().default(0),
    assists: integer("assists").notNull().default(0),
    shots: integer("shots").notNull().default(0),
    saves: integer("saves").notNull().default(0),
  },
  (table) => [primaryKey({ columns: [table.gameId, table.athleteId] })],
);
