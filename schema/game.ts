import {
  boolean,
  date,
  integer,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import { team } from "./team";

export const gameStatusEnum = pgEnum("game_status", [
  "scheduled",
  "awaiting_stats",
  "stats_submitted",
  "corrected",
  // NEW (FR-018, FR-034, FR-036, 002-full-season-data-rollout): isolated
  // migration wave — see data-model.md Migrations #1. No application code
  // referenced these 3 values until Migration 1 was confirmed live.
  "final_score_only",
  "no_data_available",
  "stats_synced",
]);

export const homeAwayEnum = pgEnum("home_away", ["home", "away"]);

export const game = pgTable("game", {
  id: uuid("id").primaryKey().defaultRandom(),
  teamId: uuid("team_id")
    .notNull()
    .references(() => team.id),
  opponent: text("opponent").notNull(),
  date: date("date").notNull(),
  homeAway: homeAwayEnum("home_away").notNull(),
  gameStatus: gameStatusEnum("game_status").notNull().default("scheduled"),
  /**
   * NEW (Phase 9, FR-012/FR-018 completeness fix): FR-018's
   * "final_score_only" status and FR-012's "final score, opponent, date"
   * backfill scope both presuppose a final score is actually stored
   * somewhere — Phase 3 (US1) added the status value and label but never
   * added a column for the score itself, so `final_score_only` games had
   * a status with no data to back it. Nullable: only ever set for a
   * final_score_only game (the MaxPreps schedule sync/backfill's score),
   * never for a sport with its own per-athlete stats (those derive their
   * displayed result from the stat rows, not this column).
   */
  teamScore: integer("team_score"),
  opponentScore: integer("opponent_score"),
  /** Custom event / meet / tournament name (e.g. "Middlesex League Championship"). Nullable. */
  eventName: text("event_name"),
  /** Scheduled start time (e.g. "3:30 PM" or "09:30"). Nullable. */
  startTime: text("start_time"),
  /** The external schedule source's id for this game (FR-013/FR-014). */
  externalSourceId: text("external_source_id").unique(),
  /** Hashed access code (research.md #3) — never stored in plaintext. */
  pinHash: text("pin_hash").notNull(),
  pinRevoked: boolean("pin_revoked").notNull().default(false),
  /**
   * Admin overhaul: when an admin (or the Add game flow) actually ISSUED a crew
   * code. Null = "No code issued". Sync jobs still create a random hashed code
   * (pin_hash is NOT NULL) but never set this, so the badge stays honest.
   */
  pinIssuedAt: timestamp("pin_issued_at", { withTimezone: true }),
  /**
   * Admin overhaul: the code encrypted with PIN_ENCRYPTION_KEY (AES-256-GCM, see
   * lib/auth/pin-crypto.ts) so an admin can view it again. The hash above is still
   * what checks crew logins. Null for codes issued before this column existed.
   */
  pinEncrypted: text("pin_encrypted"),
  /**
   * Live tracking: when the crew last pressed Finish (publish). Null = never published live.
   * Any game_event received AFTER this time is a "late tap" (the review screen shows "N new taps since Finish").
   */
  finishedAt: timestamp("finished_at", { withTimezone: true }),
  /**
   * Soft-delete (admin-panel-ux delete-game feature): a real DELETE is
   * blocked by ON DELETE NO ACTION from contribution_record, the
   * game_stat_ tables, and game_pending_result once any of those exist for
   * a game (which is most games), and would destroy the ARCH-002 audit
   * trail anyway. Null means live; every public/admin/search/entry read
   * path filters this out.
   */
  deletedAt: timestamp("deleted_at", { withTimezone: true }),
});
