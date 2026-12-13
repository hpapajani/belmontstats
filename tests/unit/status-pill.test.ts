import { describe, expect, it } from "vitest";
import { tierClassName } from "@/lib/game/status-pill-tier";
import type { GameStatus } from "@/lib/game/effective-status";

const ALL_STATUSES: GameStatus[] = [
  "scheduled",
  "awaiting_stats",
  "stats_submitted",
  "corrected",
  "final_score_only",
  "no_data_available",
  "stats_synced",
];

/** T089, FR-042: 3 visual tiers across all 7 game_status values (docs/v2/v2-design.md "Status pill (updated)"). */
describe("tierClassName", () => {
  it("maps the 2 informational statuses to the muted-outline tier", () => {
    expect(tierClassName("final_score_only")).toContain("text-muted");
    expect(tierClassName("no_data_available")).toContain("text-muted");
  });

  it("maps stats_synced to the neutral tier", () => {
    expect(tierClassName("stats_synced")).toContain("bg-raise");
  });

  it("maps every other status (action-relevant + unlisted) to the warning tier", () => {
    for (const status of [
      "scheduled",
      "awaiting_stats",
      "stats_submitted",
      "corrected",
    ] as const) {
      expect(tierClassName(status)).toContain("bg-warning-bg");
    }
  });

  it("assigns exactly one of the 3 tiers to every real status value — none fall through unmapped", () => {
    const tiers = new Set(ALL_STATUSES.map(tierClassName));
    expect(tiers.size).toBe(3);
  });
});
