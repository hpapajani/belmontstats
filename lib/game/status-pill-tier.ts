import type { GameStatus } from "@/lib/game/effective-status";

/**
 * FR-042, docs/v2/v2-design.md "Status pill (updated)": 3 visual tiers
 * across the 7 `game_status` values, so a status-grouped list (e.g. the
 * admin games page) can be scanned by pattern rather than by reading
 * every pill's text.
 *
 * | Tier            | States                                  | Treatment          |
 * | --------------- | ---------------------------------------- | ------------------ |
 * | Action-relevant | awaiting_stats, corrected (+ unlisted:    | Maroon fill        |
 * |                 | scheduled, stats_submitted — unchanged)   |                     |
 * | Informational   | final_score_only, no_data_available       | Gray-outline pill  |
 * | Automated       | stats_synced                              | Navy-fill pill     |
 *
 * Kept in a plain `.ts` module, not `components/status-pill.tsx` itself
 * — this project has no JSX-transform configured for its Vite-based test
 * runner (no `@vitejs/plugin-react`), so a `.tsx` file can't be imported
 * from a test. Splitting the pure mapping logic out keeps it directly
 * unit-testable (tests/unit/status-pill.test.ts) without adding that
 * dependency just to test a className lookup.
 */
const GRAY_OUTLINE_STATUSES = new Set<GameStatus>([
  "final_score_only",
  "no_data_available",
]);
const NAVY_STATUSES = new Set<GameStatus>(["stats_synced"]);

export function tierClassName(status: GameStatus): string {
  if (GRAY_OUTLINE_STATUSES.has(status)) {
    // border-gray-400/text-gray-700 on white clears WCAG AA (4.5:1) — verified via contrast checker, docs/v2/v2-design.md's accessibility note.
    return "border border-gray-400 bg-white text-gray-700";
  }
  if (NAVY_STATUSES.has(status)) {
    return "bg-navy text-white";
  }
  return "bg-maroon text-white"; // action-relevant + unlisted (scheduled, stats_submitted) — v1's original, unchanged treatment
}
