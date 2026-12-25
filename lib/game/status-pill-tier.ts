import type { GameStatus } from "@/lib/game/effective-status";

/**
 * FR-042, docs/v2/v2-design.md "Status pill (updated)": 3 visual tiers
 * across the 7 `game_status` values, so a status-grouped list (e.g. the
 * admin games page) can be scanned by pattern rather than by reading
 * every pill's text.
 *
 * | Tier            | States                                  | Treatment          |
 * | --------------- | ---------------------------------------- | ------------------ |
 * | Action-relevant | awaiting_stats, corrected (+ unlisted:    | Warning tint       |
 * |                 | scheduled, stats_submitted)               |                     |
 * | Informational   | final_score_only, no_data_available       | Muted outline pill |
 * | Automated       | stats_synced                              | Raised neutral pill|
 *
 * Colors are design tokens (app/globals.css), so they follow light and dark mode
 * automatically. The label text always carries the meaning, never the color alone.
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
    return "border border-line bg-panel text-muted";
  }
  if (NAVY_STATUSES.has(status)) {
    return "border border-line bg-raise text-fg";
  }
  return "border border-warning bg-warning-bg text-warning"; // action-relevant + unlisted (scheduled, stats_submitted)
}
