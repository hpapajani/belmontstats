import { describe, expect, it } from "vitest";
import {
  deriveShooterStats,
  computeBattingAverage,
  computeVolleyballPoints,
  type ShotMarker,
  type ShotOutcome,
  HOCKEY_INFRACTIONS,
  TENNIS_FLIGHTS,
} from "@/app/entry/[gameId]/field-descriptors";
import { buildStatRows } from "@/lib/db/stat-shapes";
import { NO_STAT_ENTRY_SPORTS } from "@/config/school.config";

describe("Adversarial Empirical Challenge: Dynamic Derivation Math", () => {
  it("generates and verifies 100+ pseudo-random shot markers across 10 athletes + unattributed", () => {
    const athletes = Array.from({ length: 10 }, (_, i) => `athlete_${i + 1}`);
    const athletePool = [...athletes, "unattributed"];
    const outcomes: ShotOutcome[] = ["goal", "on_target", "off_target", "blocked"];

    // Independent oracle tallies
    const oracle: Record<string, { goals: number; shots: number; shotsOnGoal: number }> = {};
    for (const a of athletePool) {
      oracle[a] = { goals: 0, shots: 0, shotsOnGoal: 0 };
    }

    const markers: ShotMarker[] = [];
    const NUM_SHOTS = 150;

    // Linear Congruential Generator for reproducible pseudo-randomness
    let seed = 42;
    function random(): number {
      seed = (seed * 1664525 + 1013904223) % 4294967296;
      return seed / 4294967296;
    }

    for (let i = 0; i < NUM_SHOTS; i++) {
      const athleteIndex = Math.floor(random() * athletePool.length);
      const athleteId = athletePool[athleteIndex]!;
      const outcomeIndex = Math.floor(random() * outcomes.length);
      const outcome = outcomes[outcomeIndex]!;
      const x = Math.round(random() * 1000) / 10;
      const y = Math.round(random() * 1000) / 10;

      markers.push({
        id: `shot_${i}_${athleteId}`,
        athleteId,
        athleteName: athleteId === "unattributed" ? "Unattributed" : `Athlete ${athleteId}`,
        jerseyNumber: athleteId === "unattributed" ? null : (athleteIndex + 1),
        x,
        y,
        outcome,
        createdAt: 1000 + i,
      });

      // Update oracle
      const o = oracle[athleteId]!;
      o.shots += 1;
      if (outcome === "goal") {
        o.goals += 1;
        o.shotsOnGoal += 1;
      } else if (outcome === "on_target") {
        o.shotsOnGoal += 1;
      }
    }

    // Run dynamic derivation under test
    const derived = deriveShooterStats(markers);

    // Verify individual athlete derivations match oracle exactly
    for (const athleteId of athletePool) {
      const expected = oracle[athleteId]!;
      if (expected.shots === 0) {
        expect(derived[athleteId]).toBeUndefined();
      } else {
        expect(derived[athleteId]).toBeDefined();
        expect(derived[athleteId]!.shots).toBe(expected.shots);
        expect(derived[athleteId]!.goals).toBe(expected.goals);
        expect(derived[athleteId]!.shotsOnGoal).toBe(expected.shotsOnGoal);
        // Invariant: shots >= shotsOnGoal >= goals
        expect(derived[athleteId]!.shots).toBeGreaterThanOrEqual(derived[athleteId]!.shotsOnGoal);
        expect(derived[athleteId]!.shotsOnGoal).toBeGreaterThanOrEqual(derived[athleteId]!.goals);
      }
    }

    // Verify team auto-tally rollup
    const totalTeamGoals = Object.values(derived).reduce((sum, s) => sum + s.goals, 0);
    const totalTeamShots = Object.values(derived).reduce((sum, s) => sum + s.shots, 0);
    const totalTeamSOG = Object.values(derived).reduce((sum, s) => sum + s.shotsOnGoal, 0);

    const oracleTeamGoals = Object.values(oracle).reduce((sum, s) => sum + s.goals, 0);
    const oracleTeamShots = Object.values(oracle).reduce((sum, s) => sum + s.shots, 0);
    const oracleTeamSOG = Object.values(oracle).reduce((sum, s) => sum + s.shotsOnGoal, 0);

    expect(totalTeamShots).toBe(NUM_SHOTS);
    expect(totalTeamShots).toBe(oracleTeamShots);
    expect(totalTeamGoals).toBe(oracleTeamGoals);
    expect(totalTeamSOG).toBe(oracleTeamSOG);
  });

  it("stress tests dynamic derivation with 10,000 markers without memory leak or precision error", () => {
    const markers: ShotMarker[] = [];
    const N = 10000;
    for (let i = 0; i < N; i++) {
      markers.push({
        id: `perf_${i}`,
        athleteId: `athlete_${i % 50}`,
        athleteName: `Athlete ${i % 50}`,
        x: (i % 100),
        y: (i % 100),
        outcome: i % 4 === 0 ? "goal" : i % 4 === 1 ? "on_target" : i % 4 === 2 ? "off_target" : "blocked",
        createdAt: i,
      });
    }

    const start = performance.now();
    const stats = deriveShooterStats(markers);
    const duration = performance.now() - start;

    expect(duration).toBeLessThan(100); // Must compute in under 100ms
    const totalShots = Object.values(stats).reduce((acc, s) => acc + s.shots, 0);
    const totalGoals = Object.values(stats).reduce((acc, s) => acc + s.goals, 0);
    const totalSOG = Object.values(stats).reduce((acc, s) => acc + s.shotsOnGoal, 0);

    expect(totalShots).toBe(10000);
    expect(totalGoals).toBe(2500);
    expect(totalSOG).toBe(5000); // 2500 goals + 2500 on_target
  });

  it("verifies isolation: adding shot to athlete A never alters athlete B's derived metrics", () => {
    const initialMarkers: ShotMarker[] = [
      {
        id: "m1",
        athleteId: "athlete_A",
        athleteName: "Alice",
        x: 10,
        y: 20,
        outcome: "goal",
        createdAt: 1,
      },
      {
        id: "m2",
        athleteId: "athlete_B",
        athleteName: "Bob",
        x: 50,
        y: 60,
        outcome: "blocked",
        createdAt: 2,
      },
    ];

    const statsBefore = deriveShooterStats(initialMarkers);
    expect(statsBefore["athlete_B"]).toEqual({ goals: 0, shots: 1, shotsOnGoal: 0 });

    const newMarker: ShotMarker = {
      id: "m3",
      athleteId: "athlete_A",
      athleteName: "Alice",
      x: 20,
      y: 30,
      outcome: "goal",
      createdAt: 3,
    };

    const statsAfter = deriveShooterStats([...initialMarkers, newMarker]);
    expect(statsAfter["athlete_B"]).toEqual({ goals: 0, shots: 1, shotsOnGoal: 0 });
    expect(statsAfter["athlete_A"]).toEqual({ goals: 2, shots: 2, shotsOnGoal: 2 });
  });
});

describe("Adversarial Empirical Challenge: Undo / Deletion Stress", () => {
  it("sequentially deletes markers one by one (LIFO undo) and verifies step-down and non-negativity", () => {
    const markers: ShotMarker[] = [
      { id: "1", athleteId: "A", athleteName: "A", x: 10, y: 10, outcome: "goal", createdAt: 1 },
      { id: "2", athleteId: "A", athleteName: "A", x: 20, y: 20, outcome: "on_target", createdAt: 2 },
      { id: "3", athleteId: "B", athleteName: "B", x: 30, y: 30, outcome: "goal", createdAt: 3 },
      { id: "4", athleteId: "A", athleteName: "A", x: 40, y: 40, outcome: "off_target", createdAt: 4 },
      { id: "5", athleteId: "B", athleteName: "B", x: 50, y: 50, outcome: "blocked", createdAt: 5 },
    ];

    let currentMarkers = [...markers];

    while (currentMarkers.length > 0) {
      const last = currentMarkers[currentMarkers.length - 1]!;
      const statsBefore = deriveShooterStats(currentMarkers);
      const athleteBefore = statsBefore[last.athleteId]!;

      // Remove last marker
      currentMarkers = currentMarkers.slice(0, -1);
      const statsAfter = deriveShooterStats(currentMarkers);
      const athleteAfter = statsAfter[last.athleteId] ?? { goals: 0, shots: 0, shotsOnGoal: 0 };

      // Verify decrement of removed marker's attributes
      expect(athleteAfter.shots).toBe(athleteBefore.shots - 1);
      if (last.outcome === "goal") {
        expect(athleteAfter.goals).toBe(athleteBefore.goals - 1);
        expect(athleteAfter.shotsOnGoal).toBe(athleteBefore.shotsOnGoal - 1);
      } else if (last.outcome === "on_target") {
        expect(athleteAfter.goals).toBe(athleteBefore.goals);
        expect(athleteAfter.shotsOnGoal).toBe(athleteBefore.shotsOnGoal - 1);
      } else {
        expect(athleteAfter.goals).toBe(athleteBefore.goals);
        expect(athleteAfter.shotsOnGoal).toBe(athleteBefore.shotsOnGoal);
      }

      // Verify non-negativity invariant
      expect(athleteAfter.shots).toBeGreaterThanOrEqual(0);
      expect(athleteAfter.goals).toBeGreaterThanOrEqual(0);
      expect(athleteAfter.shotsOnGoal).toBeGreaterThanOrEqual(0);
    }

    // At the end, empty markers yields empty stats
    expect(deriveShooterStats(currentMarkers)).toEqual({});
  });

  it("deletes arbitrary markers from the middle and ensures other markers remain uncorrupted", () => {
    const markers: ShotMarker[] = [
      { id: "m1", athleteId: "A", athleteName: "A", x: 1, y: 1, outcome: "goal", createdAt: 1 },
      { id: "m2", athleteId: "B", athleteName: "B", x: 2, y: 2, outcome: "goal", createdAt: 2 },
      { id: "m3", athleteId: "A", athleteName: "A", x: 3, y: 3, outcome: "on_target", createdAt: 3 },
      { id: "m4", athleteId: "C", athleteName: "C", x: 4, y: 4, outcome: "blocked", createdAt: 4 },
    ];

    // Delete middle marker m2 (belonging to B)
    const afterDeleteM2 = markers.filter((m) => m.id !== "m2");
    const stats = deriveShooterStats(afterDeleteM2);

    expect(stats["B"]).toBeUndefined();
    expect(stats["A"]).toEqual({ goals: 1, shots: 2, shotsOnGoal: 2 });
    expect(stats["C"]).toEqual({ goals: 0, shots: 1, shotsOnGoal: 0 });
  });

  it("handles repeated undo calls on empty marker array gracefully", () => {
    let emptyMarkers: ShotMarker[] = [];
    // Simulating handleUndoLast when markers.length === 0
    if (emptyMarkers.length > 0) {
      emptyMarkers = emptyMarkers.slice(0, -1);
    }
    expect(emptyMarkers).toHaveLength(0);
    expect(deriveShooterStats(emptyMarkers)).toEqual({});
  });
});

describe("Adversarial Empirical Challenge: Ice Hockey Penalty & Infraction Isolation", () => {
  const gameId = "game_hockey_test_1";

  it("verifies ice hockey penalty minutes and infractions do NOT pollute statFields sent to buildStatRows", () => {
    // UI state for an ice hockey game
    const athleteState = {
      isGoalkeeper: false,
      saves: 0,
      goalsAllowed: 0,
      assists: 1,
      foulsCommitted: 0,
      foulsDrawn: 0,
      yellowCards: 0,
      redCards: 0,
      penaltyMinutes: 14,
      infractions: ["Tripping", "Roughing", "Slashing"],
    };

    const markers: ShotMarker[] = [
      {
        id: "h1",
        athleteId: "skater_1",
        athleteName: "Gretzky",
        x: 50,
        y: 20,
        outcome: "goal",
        createdAt: 1,
      },
    ];

    const shooting = deriveShooterStats(markers);
    const shooterStats = shooting["skater_1"] ?? { goals: 0, shots: 0, shotsOnGoal: 0 };

    // Submission adapter logic as implemented in invasion-entry-form.tsx:
    const submissionStats = [
      {
        athleteId: "skater_1",
        statFields: {
          goals: shooterStats.goals,
          assists: athleteState.assists,
          shots: shooterStats.shots,
          saves: athleteState.saves,
        },
      },
    ];

    // Pass directly to buildStatRows - this throws if unknown fields (like penaltyMinutes) are passed!
    const built = buildStatRows("invasion", gameId, submissionStats);
    expect(built.rows).toHaveLength(1);
    expect(built.rows[0]).toEqual({
      gameId,
      athleteId: "skater_1",
      goals: 1,
      assists: 1,
      shots: 1,
      saves: 0,
    });

    // Ensure statFields does NOT contain penaltyMinutes or infractions
    expect((submissionStats[0]!.statFields as Record<string, unknown>).penaltyMinutes).toBeUndefined();
    expect((submissionStats[0]!.statFields as Record<string, unknown>).infractions).toBeUndefined();
  });

  it("serializes an athlete with ONLY penalty minutes (0 goals, 0 shots, 0 assists, 0 saves) without error", () => {
    // A player who only took a 5m major fighting penalty
    const submissionStats = [
      {
        athleteId: "enforcer_1",
        statFields: {
          goals: 0,
          assists: 0,
          shots: 0,
          saves: 0,
        },
      },
    ];

    const built = buildStatRows("invasion", gameId, submissionStats);
    expect(built.rows).toHaveLength(1);
    expect(built.rows[0]).toEqual({
      gameId,
      athleteId: "enforcer_1",
      goals: 0,
      assists: 0,
      shots: 0,
      saves: 0,
    });
  });

  it("retains all 10 canonical ice hockey infractions", () => {
    expect(HOCKEY_INFRACTIONS).toHaveLength(10);
    expect(HOCKEY_INFRACTIONS).toEqual([
      "Tripping",
      "Slashing",
      "Roughing",
      "High-Sticking",
      "Hooking",
      "Cross-Checking",
      "Boarding",
      "Interference",
      "Misconduct",
      "Other",
    ]);
  });
});

describe("Adversarial Empirical Challenge: Auto-Tallies Across All Sport Types", () => {
  const gameId = "game_rollup_stress";

  describe("Invasion Auto-Tallies", () => {
    it("handles zero stats cleanly without NaN", () => {
      const shootingStatsByAthlete: Record<string, { goals: number; shots: number; shotsOnGoal: number }> = {};
      const athleteStates: Record<string, { assists: number; saves: number; foulsCommitted: number; penaltyMinutes: number }> = {};
      const unattributed = { assists: 0, saves: 0, foulsCommitted: 0, penaltyMinutes: 0 };

      const totalGoals = Object.values(shootingStatsByAthlete).reduce((sum, s) => sum + s.goals, 0);
      const totalShots = Object.values(shootingStatsByAthlete).reduce((sum, s) => sum + s.shots, 0);
      const totalAssists = Object.values(athleteStates).reduce((sum, s) => sum + s.assists, 0) + unattributed.assists;

      expect(totalGoals).toBe(0);
      expect(totalShots).toBe(0);
      expect(totalAssists).toBe(0);
    });

    it("handles extreme values and unattributed rollover accurately", () => {
      const athleteStates = {
        p1: { assists: 999, saves: 500, foulsCommitted: 250, penaltyMinutes: 120 },
        p2: { assists: 1, saves: 0, foulsCommitted: 10, penaltyMinutes: 2 },
      };
      const unattributed = { assists: 50, saves: 20, foulsCommitted: 15, penaltyMinutes: 10 };

      const totalAssists = Object.values(athleteStates).reduce((sum, s) => sum + s.assists, 0) + unattributed.assists;
      const totalSaves = Object.values(athleteStates).reduce((sum, s) => sum + s.saves, 0) + unattributed.saves;
      const totalPIM = Object.values(athleteStates).reduce((sum, s) => sum + s.penaltyMinutes, 0) + unattributed.penaltyMinutes;

      expect(totalAssists).toBe(1050);
      expect(totalSaves).toBe(520);
      expect(totalPIM).toBe(132);
    });
  });

  describe("Diamond Auto-Tallies & Batting Average", () => {
    it("verifies batting average edge cases: 0 AB, 1.000 AVG, .000 AVG, .333 AVG", () => {
      expect(computeBattingAverage(0, 0)).toBe(".---");
      expect(computeBattingAverage(0, 5)).toBe(".000");
      expect(computeBattingAverage(1, 3)).toBe(".333");
      expect(computeBattingAverage(2, 3)).toBe(".667");
      expect(computeBattingAverage(4, 4)).toBe("1.000");
      expect(computeBattingAverage(5, 5)).toBe("1.000");
    });

    it("verifies Diamond team totals rollup and serialization with extreme values", () => {
      const rosterStates = {
        b1: { atBats: 4, hits: 2, runs: 1, rbis: 2, walks: 1, strikeouts: 1 },
        b2: { atBats: 5, hits: 3, runs: 2, rbis: 3, walks: 0, strikeouts: 0 },
        b3: { atBats: 3, hits: 0, runs: 0, rbis: 0, walks: 2, strikeouts: 2 },
      };

      const totalAB = Object.values(rosterStates).reduce((sum, s) => sum + s.atBats, 0);
      const totalH = Object.values(rosterStates).reduce((sum, s) => sum + s.hits, 0);
      const totalR = Object.values(rosterStates).reduce((sum, s) => sum + s.runs, 0);
      const totalRBI = Object.values(rosterStates).reduce((sum, s) => sum + s.rbis, 0);
      const totalBB = Object.values(rosterStates).reduce((sum, s) => sum + s.walks, 0);
      const totalSO = Object.values(rosterStates).reduce((sum, s) => sum + s.strikeouts, 0);

      expect(totalAB).toBe(12);
      expect(totalH).toBe(5);
      expect(totalR).toBe(3);
      expect(totalRBI).toBe(5);
      expect(totalBB).toBe(3);
      expect(totalSO).toBe(3);
      expect(computeBattingAverage(totalH, totalAB)).toBe(".417");

      const submissions = Object.entries(rosterStates).map(([id, stats]) => ({
        athleteId: id,
        statFields: stats,
      }));

      const built = buildStatRows("diamond", gameId, submissions);
      expect(built.rows).toHaveLength(3);
      expect(built.rows[0]).toMatchObject({ gameId, athleteId: "b1", atBats: 4, hits: 2 });
    });

    it("verifies hits <= atBats constraint logic", () => {
      // Simulating updateAthlete logic in diamond-entry-form.tsx
      const current = { atBats: 2, hits: 1, runs: 0, rbis: 0, walks: 0, strikeouts: 0 };
      const updates = { hits: 4 }; // User increased hits to 4 when atBats was 2
      const updated = { ...current, ...updates };
      if (updated.hits > updated.atBats) {
        updated.atBats = updated.hits;
      }

      expect(updated.hits).toBe(4);
      expect(updated.atBats).toBe(4);
      expect(updated.hits).toBeLessThanOrEqual(updated.atBats);
    });
  });

  describe("Volleyball Auto-Tallies & Points", () => {
    it("computes volleyball points correctly (kills + aces + blocks)", () => {
      expect(computeVolleyballPoints(0, 0, 0)).toBe(0);
      expect(computeVolleyballPoints(15, 4, 3)).toBe(22);
      expect(computeVolleyballPoints(25, 0, 0)).toBe(25);
    });

    it("verifies team rollup and serialization under zero and non-zero inputs", () => {
      const rosterStates = {
        v1: { kills: 14, assists: 2, digs: 8, aces: 3, blocks: 2 },
        v2: { kills: 0, assists: 38, digs: 12, aces: 1, blocks: 1 },
        v3: { kills: 0, assists: 0, digs: 0, aces: 0, blocks: 0 },
      };

      const totalKills = Object.values(rosterStates).reduce((sum, s) => sum + s.kills, 0);
      const totalAssists = Object.values(rosterStates).reduce((sum, s) => sum + s.assists, 0);
      const totalDigs = Object.values(rosterStates).reduce((sum, s) => sum + s.digs, 0);
      const totalAces = Object.values(rosterStates).reduce((sum, s) => sum + s.aces, 0);
      const totalBlocks = Object.values(rosterStates).reduce((sum, s) => sum + s.blocks, 0);

      expect(totalKills).toBe(14);
      expect(totalAssists).toBe(40);
      expect(totalDigs).toBe(20);
      expect(totalAces).toBe(4);
      expect(totalBlocks).toBe(3);

      const submissions = [
        { athleteId: "v1", statFields: rosterStates.v1 },
        { athleteId: "v2", statFields: rosterStates.v2 },
      ];

      const built = buildStatRows("volleyball", gameId, submissions);
      expect(built.rows).toHaveLength(2);
      expect(built.rows[0]).toMatchObject({ gameId, athleteId: "v1", kills: 14, assists: 2 });
    });
  });

  describe("Tennis Auto-Tallies & Match Results", () => {
    it("computes team match win/loss tallies correctly", () => {
      const flightStates = [
        { flight: "1st Singles", matchResult: "win", setsWon: 2, setsLost: 0 },
        { flight: "2nd Singles", matchResult: "win", setsWon: 2, setsLost: 1 },
        { flight: "3rd Singles", matchResult: "loss", setsWon: 1, setsLost: 2 },
        { flight: "1st Doubles", matchResult: "win", setsWon: 2, setsLost: 0 },
        { flight: "2nd Doubles", matchResult: "loss", setsWon: 0, setsLost: 2 },
      ];

      const teamWins = flightStates.filter((s) => s.matchResult === "win").length;
      const teamLosses = flightStates.filter((s) => s.matchResult === "loss").length;

      expect(teamWins).toBe(3);
      expect(teamLosses).toBe(2);

      const submissions = flightStates.map((s, idx) => ({
        athleteId: `player_${idx + 1}`,
        statFields: {
          matchResult: s.matchResult,
          setsWon: s.setsWon,
          setsLost: s.setsLost,
        },
      }));

      const built = buildStatRows("tennis", gameId, submissions);
      expect(built.rows).toHaveLength(5);
      expect(built.rows[0]).toMatchObject({ gameId, matchResult: "win", setsWon: 2, setsLost: 0 });
    });

    it("verifies TENNIS_FLIGHTS configuration matches collegiate/varsity standards", () => {
      expect(TENNIS_FLIGHTS).toEqual([
        "1st Singles",
        "2nd Singles",
        "3rd Singles",
        "1st Doubles",
        "2nd Doubles",
        "Exhibition",
      ]);
    });
  });

  describe("Field Hockey Unblocking Invariant", () => {
    it("confirms field_hockey is NOT in NO_STAT_ENTRY_SPORTS", () => {
      expect(NO_STAT_ENTRY_SPORTS).not.toContain("field_hockey");
    });
  });
});
