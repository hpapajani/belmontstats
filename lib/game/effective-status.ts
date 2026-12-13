import {
  schoolConfig,
  AUTO_SYNCED_SPORTS,
  NO_STAT_ENTRY_SPORTS,
  type SportName,
} from "@/config/school.config";

export type GameStatus =
  | "scheduled"
  | "awaiting_stats"
  | "stats_submitted"
  | "corrected"
  | "final_score_only"
  | "no_data_available"
  | "stats_synced";

/**
 * data-model.md's state machine describes `scheduled → awaiting_stats` as
 * triggered by "the game date passes, no submission" — a fact about the
 * calendar, not an event any code path writes. Rather than a cron job
 * flipping the stored column, the effective status is computed at read
 * time: `scheduled` stays `scheduled` in the DB forever until a real
 * submission changes it, but displays as `awaiting_stats` once its date
 * has passed (FR-002/FR-014, SC-002's three played-game states).
 *
 * Two sport categories branch away from that default once the date
 * passes: the 3 auto-synced sports (cross country, indoor/outdoor
 * track — FR-027/028/031) compute to `no_data_available` instead
 * (FR-034) — there's no crew fallback for these sports, so "Stats
 * pending" would be a lie. Field hockey (FR-006, FR-018) computes to
 * `final_score_only` instead — it never gets a box score at all, ever.
 * `final_score_only` and `stats_synced` are also stored values written
 * directly by application code (the MaxPreps historical backfill, the
 * stat-sync pipeline) and pass through unchanged in that case.
 */
export function getEffectiveGameStatus(
  status: GameStatus,
  date: string,
  sport: SportName,
): GameStatus {
  if (status === "scheduled" && date <= todayIso()) {
    if (AUTO_SYNCED_SPORTS.has(sport)) {
      return "no_data_available";
    }
    if (NO_STAT_ENTRY_SPORTS.has(sport)) {
      return "final_score_only";
    }
    return "awaiting_stats";
  }
  return status;
}

/**
 * Whether a game's PIN-protected stat-entry flow should ever be offered
 * for its current effective status (T015, T068, FR-031/FR-047).
 * `no_data_available` and `final_score_only` are both permanent,
 * no-entry states regardless of sport. The 4 auto-synced sports are
 * stricter still: FR-031 disallows a human's *initial* from-scratch
 * entry for them entirely — only `stats_synced` (a script populated
 * this game; FR-047's correction path) is ever enterable, never
 * `scheduled`/`awaiting_stats` the way every other sport allows.
 */
export function canEnterStats(status: GameStatus, sport: SportName): boolean {
  if (AUTO_SYNCED_SPORTS.has(sport)) {
    return status === "stats_synced";
  }
  return status !== "no_data_available" && status !== "final_score_only";
}

/**
 * Today's date ("YYYY-MM-DD") in the SCHOOL's time zone, not UTC.
 *
 * Why this matters: `new Date().toISOString()` is always UTC. At 8 PM Eastern
 * it is already 1 AM (tomorrow) in UTC, so "today" flipped a day early every
 * evening and tonight's game looked like it was in the past. Python analogy:
 * `datetime.now(ZoneInfo("America/New_York")).date().isoformat()`.
 *
 * `now` is a parameter only so tests can pretend it is a different moment.
 */
export function todayIso(now: Date = new Date()): string {
  // The "en-CA" (Canadian English) locale happens to print dates as YYYY-MM-DD.
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: schoolConfig.timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

/** Adds (or subtracts) whole days to a "YYYY-MM-DD" string. Calendar math only, so time zones cannot shift it. */
export function addDaysIso(iso: string, days: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
