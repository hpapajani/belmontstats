import { describe, expect, it } from "vitest";
import {
  deriveShooterStats,
  type ShotMarker,
  type ShotOutcome,
} from "@/app/entry/[gameId]/field-descriptors";
import {
  countByAthlete,
  deriveStatSubmissions,
  type LiveEventLike,
} from "@/lib/db/derive-stats";
import { buildStatRows } from "@/lib/db/stat-shapes";

/**
 * PARITY TEST (decision Q. 7): the new event-based totals must equal what the
 * OLD entry form worked out with deriveShooterStats, for the same plays.
 * The old function is the "answer key". If someone changes a rule by accident
 * (for example, a goal stops counting as a shot on goal), this fails.
 *
 * Delete the old-function half of this file only when the old invasion form
 * is retired (see TODOS.md), and turn the scenarios into fixed expectations.
 */

type Shot = [athlete: string, outcome: ShotOutcome];

/** Builds the old form's shot markers from a list of shots. */
const asMarkers = (shots: Shot[]): ShotMarker[] =>
  shots.map(([athleteId, outcome], i) => ({
    id: `m${i}`,
    athleteId,
    athleteName: athleteId,
    x: 50,
    y: 50,
    outcome,
    createdAt: i,
  }));

/** Builds the new event log from the same shots. */
const asEvents = (shots: Shot[]): LiveEventLike[] =>
  shots.map(([athleteId, outcome]) => ({ athleteId, type: outcome }));

const SCENARIOS: Record<string, Shot[]> = {
  "no shots": [],
  "one goal": [["a", "goal"]],
  "one shot of each outcome": [["a", "goal"], ["a", "on_target"], ["a", "off_target"], ["a", "blocked"]],
  "two players": [["a", "goal"], ["b", "on_target"], ["a", "off_target"], ["b", "blocked"], ["b", "goal"]],
  "only misses": [["a", "off_target"], ["a", "blocked"], ["b", "off_target"]],
  "a hat trick": [["a", "goal"], ["a", "goal"], ["a", "goal"]],
  "lots of on-target saves": [["a", "on_target"], ["a", "on_target"], ["b", "on_target"]],
};

describe("event totals match the old form's shot rules", () => {
  for (const [name, shots] of Object.entries(SCENARIOS)) {
    it(`scenario: ${name}`, () => {
      const old = deriveShooterStats(asMarkers(shots));
      const counts = countByAthlete(asEvents(shots));
      const submissions = deriveStatSubmissions("invasion", asEvents(shots));
      for (const athlete of new Set(shots.map((s) => s[0]))) {
        const row = submissions.find((s) => s.athleteId === athlete)!.statFields as Record<string, number>;
        expect(row.goals).toBe(old[athlete]!.goals);
        expect(row.shots).toBe(old[athlete]!.shots);
        // Shots on goal are not published, but the rule must still match: goals + on-target shots.
        const c = counts.get(athlete)!;
        expect((c.goal ?? 0) + (c.on_target ?? 0)).toBe(old[athlete]!.shotsOnGoal);
      }
    });
  }

  it("matches on 300 random games (a simple repeatable random generator, so the test never flakes)", () => {
    let seed = 12345;
    const next = () => (seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296;
    const outcomes: ShotOutcome[] = ["goal", "on_target", "off_target", "blocked"];
    for (let game = 0; game < 300; game++) {
      const shots: Shot[] = Array.from({ length: Math.floor(next() * 25) }, () => [
        ["a", "b", "c", "d"][Math.floor(next() * 4)]!,
        outcomes[Math.floor(next() * 4)]!,
      ]);
      const old = deriveShooterStats(asMarkers(shots));
      const submissions = deriveStatSubmissions("invasion", asEvents(shots));
      for (const [athlete, mine] of Object.entries(old)) {
        const row = submissions.find((s) => s.athleteId === athlete)!.statFields as Record<string, number>;
        expect(row.goals).toBe(mine.goals);
        expect(row.shots).toBe(mine.shots);
      }
    }
  });
});

describe("other rules of the derivation", () => {
  it("counts assists and saves per player", () => {
    const [row] = deriveStatSubmissions("invasion", [
      { athleteId: "a", type: "assist" },
      { athleteId: "a", type: "assist" },
      { athleteId: "a", type: "save" },
    ]);
    expect(row!.statFields).toEqual({ goals: 0, assists: 2, shots: 0, saves: 1 });
  });

  it("ignores undone (deleted) plays", () => {
    const [row] = deriveStatSubmissions("invasion", [
      { athleteId: "a", type: "goal" },
      { athleteId: "a", type: "goal", deletedAt: new Date() },
    ]);
    expect((row!.statFields as { goals: number }).goals).toBe(1);
  });

  it("leaves 'Unknown player' plays out of the published rows", () => {
    const rows = deriveStatSubmissions("invasion", [
      { athleteId: null, type: "goal" },
      { athleteId: "a", type: "assist" },
    ]);
    expect(rows.map((r) => r.athleteId)).toEqual(["a"]);
  });

  it("keeps fouls, cards and ejections out of the published soccer-family fields", () => {
    const [row] = deriveStatSubmissions("invasion", [
      { athleteId: "a", type: "yellow" },
      { athleteId: "a", type: "foul" },
      { athleteId: "a", type: "eject" },
    ]);
    expect(row!.statFields).toEqual({ goals: 0, assists: 0, shots: 0, saves: 0 });
  });

  it("works out basketball points, and counts flagrant fouls as personal fouls", () => {
    const [row] = deriveStatSubmissions("basketball", [
      { athleteId: "a", type: "pts1" },
      { athleteId: "a", type: "pts2" },
      { athleteId: "a", type: "pts2" },
      { athleteId: "a", type: "pts3" },
      { athleteId: "a", type: "reb" },
      { athleteId: "a", type: "foul" },
      { athleteId: "a", type: "flagrant" },
      { athleteId: "a", type: "tech" }, // technical fouls stay in the event log only
    ]);
    expect(row!.statFields).toEqual({
      points: 1 + 2 + 2 + 3, rebounds: 1, assists: 0, steals: 0, blocks: 0, turnovers: 0, fouls: 2,
    });
  });

  it("produces rows that the existing publish code accepts (same validation as the old forms)", () => {
    const invasion = deriveStatSubmissions("invasion", [{ athleteId: "a", type: "goal" }]);
    expect(() => buildStatRows("invasion", "game-1", invasion)).not.toThrow();
    const basketball = deriveStatSubmissions("basketball", [{ athleteId: "a", type: "pts2" }]);
    expect(() => buildStatRows("basketball", "game-1", basketball)).not.toThrow();
  });

  it("refuses a stat shape that has no live tracking", () => {
    expect(() => deriveStatSubmissions("volleyball", [])).toThrow(/does not support/);
  });
});
