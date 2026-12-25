import { index, pgTable, real, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { athlete } from "./athlete";
import { game } from "./game";

/**
 * Live tracking: ONE ROW PER TAP the stats crew makes during a game
 * (an "event log", like a scorekeeper's notebook).
 *
 * The box score totals are worked out FROM these rows when the crew presses
 * Finish (see lib/db/derive-stats.ts). Because every tap is its own row:
 *   - Undo just marks a row deleted (deleted_at) instead of editing a total,
 *   - two phones can track one game without overwriting each other,
 *   - fouls, cards and shot locations are kept (the old forms threw them away).
 */
export const gameEvent = pgTable(
  "game_event",
  {
    /**
     * Created by the PHONE (crypto.randomUUID), not by the database. If a bad connection
     * makes the phone send the same tap twice, the second copy has the same id and is
     * ignored. That is what makes retries safe.
     */
    id: uuid("id").primaryKey(),
    gameId: uuid("game_id")
      .notNull()
      .references(() => game.id),
    /** Null means "Unknown player" (the crew saw a play but not who). */
    athleteId: uuid("athlete_id").references(() => athlete.id),
    /** The action key, e.g. "goal" or "yellow". Checked against config/live-actions.ts before saving. */
    type: text("type").notNull(),
    /** Where a shot happened, in field units (see the maps in the mockup). Null when no location was given. */
    x: real("x"),
    y: real("y"),
    /** Who was tapping (the name or initials typed at the start). Same habit as contribution_record. */
    contributorName: text("contributor_name").notNull(),
    /** The time on the PHONE when the tap happened. Keeps plays in order even if they sync late. */
    occurredAt: timestamp("occurred_at", { withTimezone: true }).notNull(),
    /** The time the server received it. Compared with game.finished_at to spot taps that arrived after publishing. */
    receivedAt: timestamp("received_at", { withTimezone: true }).notNull().defaultNow(),
    /** Set by Undo. The row stays for the audit trail but no longer counts. */
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
  },
  // Finish and the review screen read every event for one game, so look them up by game fast.
  (table) => [index("game_event_game_id_idx").on(table.gameId)],
);
