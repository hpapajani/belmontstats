import {
  integer,
  numeric,
  pgTable,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import { game } from "./game";
import { team } from "./team";

/**
 * NEW (Gate 4 finding, 2026-09-14): a historical backfill (Athletic.net,
 * later SwimCloud) can report an individual result for an athlete name
 * that has no matching RosterEntry — expected for the 2025-26 historical
 * teams, which were seeded with no roster at all (FR-008 scoped roster
 * entry to current fall teams only). Rather than silently discarding
 * that result (the ongoing sync's behavior, appropriate there since a
 * human crew already vetted the roster) or auto-creating an Athlete with
 * no human review (rejected — founder decision 2026-09-14), each
 * unmatched result is held here until an admin resolves it via
 * `/admin/backfill-review`: "create" turns it into a real Athlete +
 * RosterEntry and attaches every pending result for that (team, name)
 * pair; "ignore" deletes them. Rows are deleted on resolution — this
 * table only ever holds what's still awaiting a decision.
 */
export const gamePendingResult = pgTable("game_pending_result", {
  id: uuid("id").primaryKey().defaultRandom(),
  gameId: uuid("game_id")
    .notNull()
    .references(() => game.id),
  teamId: uuid("team_id")
    .notNull()
    .references(() => team.id),
  athleteName: text("athlete_name").notNull(),
  eventName: text("event_name").notNull(),
  resultValue: numeric("result_value", { mode: "number" }).notNull(),
  /** "time" | "distance" | null (diving-shaped: always a judged score, no type choice — mirrors ExternalStatResult's own optional resultType). */
  resultType: text("result_type"),
  place: integer("place"),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});
