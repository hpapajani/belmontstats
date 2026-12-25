import { boolean, integer, pgTable, primaryKey, uuid } from "drizzle-orm/pg-core";
import { athlete } from "./athlete";
import { team } from "./team";

export const rosterEntry = pgTable(
  "roster_entry",
  {
    athleteId: uuid("athlete_id")
      .notNull()
      .references(() => athlete.id),
    teamId: uuid("team_id")
      .notNull()
      .references(() => team.id),
    /**
     * NEW (002-full-season-data-rollout, requested mid-implementation):
     * optional jersey/uniform number, per-team (the same athlete can wear
     * a different number on a different team). Nullable — not every
     * roster entry has a known number, and it's cosmetic, not required
     * for any existing feature (stat entry keys off athleteId, not this).
     */
    jerseyNumber: integer("jersey_number"),
    /** Live tracking: true for a goalie, so the live screen can show the GK badge. Per team, like the jersey number. */
    isGoalie: boolean("is_goalie").notNull().default(false),
  },
  (table) => [primaryKey({ columns: [table.athleteId, table.teamId] })],
);
