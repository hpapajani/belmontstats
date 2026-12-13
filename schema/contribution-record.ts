import { pgEnum, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { game } from "./game";

/**
 * ARCH-002 audit trail: actor, action, resource, IP, timestamp.
 * "create"/"remove" (NEW, 002-full-season-data-rollout) cover roster-entry
 * and Season/Team mutations, which aren't tied to a Game (data-model.md
 * ContributionRecord section) — see `gameId` below.
 */
export const contributionActionEnum = pgEnum("contribution_action", [
  "submit",
  "edit",
  "revoke",
  "create",
  "remove",
  /**
   * NEW (003-v3-roadmap/admin-panel-ux): true revoke-without-reissue —
   * distinct from the existing "revoke" value above, which (despite its
   * name) actually means regenerate/reissue (lib/db/admin-games.ts's
   * revokeAndReissuePin, already shipped). This is the genuinely new,
   * dangerous capability that can leave a game with no valid PIN.
   */
  "pin_revoke",
]);

export const contributionRecord = pgTable("contribution_record", {
  id: uuid("id").primaryKey().defaultRandom(),
  /**
   * NULL for roster-entry/Season/Team mutations (NEW, 002-full-season-
   * data-rollout) — those aren't tied to a Game at all; `resource` carries
   * the roster entry's or team's ID instead. data-model.md's
   * ContributionRecord section describes reusing this shape "with
   * `resource` set to the roster entry's or team's ID rather than a game
   * ID," which requires `gameId` to be nullable — not stated explicitly in
   * data-model.md, but required by that reuse (documented deviation, see
   * specs/002-full-season-data-rollout's Notes on implementation-time
   * deviations).
   */
  gameId: uuid("game_id").references(() => game.id),
  /** Self-reported, not authenticated (FR-009) — "admin" for revoke actions. */
  contributorName: text("contributor_name").notNull(),
  action: contributionActionEnum("action").notNull(),
  /** Denormalized resource reference for direct audit-trail queries. */
  resource: text("resource").notNull(),
  ipAddress: text("ip_address").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});
