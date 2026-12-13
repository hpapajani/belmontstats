import type { Gender, SportName } from "@/config/school.config";

export interface ExternalGame {
  /** The external source's stable identifier for this game (FR-013/FR-014). */
  externalSourceId: string;
  opponent: string;
  /** ISO date string, e.g. "2026-09-20". */
  date: string;
  homeAway: "home" | "away";
  /**
   * Present only once the source has reported a final result (FR-012,
   * FR-018) — absent for a game that hasn't been played yet. Undefined,
   * not 0, means "unknown," so a 0-0 tie is representable.
   */
  teamScore?: number;
  opponentScore?: number;
}

/**
 * Boundary interface for "wherever the schedule data comes from." Kept
 * separate from the sync logic (sync.ts) so the sync/upsert/alert behavior
 * — the actually-specifiable, testable part of FR-013/014/015 — can be unit
 * and integration tested against a fake source, without depending on a
 * real external site's markup (research.md scope: MaxPreps per
 * docs/v1/v1-eng-review.md).
 */
export interface ExternalScheduleSource {
  fetchSchedule(input: {
    sport: SportName;
    gender: Gender;
    teamSourceUrl: string;
  }): Promise<ExternalGame[]>;
}

/** NEW (FR-046, research.md #1, 002-full-season-data-rollout) — matches schema/sync-status.ts's `sync_source` enum. */
export type SyncSource = "athleticnet"; // "swimcloud" removed 2026-12-12 (legal audit T2.10)

/**
 * NEW (FR-035, 002-full-season-data-rollout, data-model.md
 * ExternalStatSource section): per-athlete result from an ongoing sync
 * OR a historical backfill. Never implies creating a Game — that
 * decision belongs to the consumer (`stat-sync.ts` never creates one;
 * the backfill scripts do, per contracts/stat-sync.md).
 */
export interface ExternalStatResult {
  /** Joins to Game via (team, date) per FR-026's dedup key. */
  date: string;
  opponent: string;
  athleteResults: {
    /** Matched against RosterEntry by name; unmatched → logged, not blocking (Edge Cases). */
    athleteName: string;
    eventName: string;
    resultValue: number;
    /** Omitted when the source doesn't say; track then defaults to "time". */
    resultType?: "time" | "distance";
    place?: number;
  }[];
}

/**
 * Boundary interface for "wherever per-athlete stat results come from"
 * (Athletic.net) — mirrors `ExternalScheduleSource`'s shape
 * exactly, same testable-against-a-fake-source reasoning (research.md
 * #2). `athleticnet-source.ts` implements
 * this once for two different consumers: the ongoing sync
 * (`stat-sync.ts`, attach-only) and the historical backfill scripts
 * (create-if-missing) — see contracts/stat-sync.md.
 */
export interface ExternalStatSource {
  fetchResults(input: {
    sport: SportName;
    gender: Gender;
    teamSourceUrl: string;
  }): Promise<ExternalStatResult[]>;
}
