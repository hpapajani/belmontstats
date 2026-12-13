import { describe, expect, it } from "vitest";
import {
  deriveShooterStats,
  type ShotMarker,
  type ShotOutcome,
  HOCKEY_INFRACTIONS,
  computeBattingAverage,
  computeVolleyballPoints,
  TENNIS_FLIGHTS,
} from "@/app/entry/[gameId]/field-descriptors";
import { buildStatRows } from "@/lib/db/stat-shapes";

describe("Invasion Shot Chart & Shooting Derivations", () => {
  const dummyAthlete1 = "athlete-uuid-1";
  const dummyAthlete2 = "athlete-uuid-2";

  it("dynamically derives goals, shots, and shots on goal (SOG) from placed shot markers", () => {
    const markers: ShotMarker[] = [
      {
        id: "m-1",
        athleteId: dummyAthlete1,
        athleteName: "Alice Smith",
        jerseyNumber: 9,
        x: 45.2,
        y: 20.1,
        outcome: "goal",
        period: "1st Half",
        createdAt: 1000,
      },
      {
        id: "m-2",
        athleteId: dummyAthlete1,
        athleteName: "Alice Smith",
        jerseyNumber: 9,
        x: 52.0,
        y: 35.4,
        outcome: "on_target",
        period: "1st Half",
        createdAt: 2000,
      },
      {
        id: "m-3",
        athleteId: dummyAthlete1,
        athleteName: "Alice Smith",
        jerseyNumber: 9,
        x: 38.0,
        y: 40.0,
        outcome: "off_target",
        period: "2nd Half",
        createdAt: 3000,
      },
      {
        id: "m-4",
        athleteId: dummyAthlete1,
        athleteName: "Alice Smith",
        jerseyNumber: 9,
        x: 48.0,
        y: 25.0,
        outcome: "blocked",
        period: "2nd Half",
        createdAt: 4000,
      },
      // Athlete 2: 1 Goal
      {
        id: "m-5",
        athleteId: dummyAthlete2,
        athleteName: "Bob Jones",
        jerseyNumber: 10,
        x: 50.0,
        y: 15.0,
        outcome: "goal",
        period: "2nd Half",
        createdAt: 5000,
      },
      // Unattributed: 1 on_target
      {
        id: "m-6",
        athleteId: "unattributed",
        athleteName: "Unattributed Shot",
        jerseyNumber: null,
        x: 60.0,
        y: 30.0,
        outcome: "on_target",
        period: "2nd Half",
        createdAt: 6000,
      },
    ];

    const stats = deriveShooterStats(markers);

    // Athlete 1: 4 shots total, 1 goal, 2 SOG (goal + on_target)
    expect(stats[dummyAthlete1]).toEqual({
      goals: 1,
      shots: 4,
      shotsOnGoal: 2,
    });

    // Athlete 2: 1 shot, 1 goal, 1 SOG
    expect(stats[dummyAthlete2]).toEqual({
      goals: 1,
      shots: 1,
      shotsOnGoal: 1,
    });

    // Unattributed: 1 shot, 0 goals, 1 SOG
    expect(stats["unattributed"]).toEqual({
      goals: 0,
      shots: 1,
      shotsOnGoal: 1,
    });
  });

  it("handles empty markers cleanly", () => {
    const stats = deriveShooterStats([]);
    expect(stats).toEqual({});
  });
});

describe("Team Auto-Tally Rollups", () => {
  it("computes live team totals combining individual athletes and the unattributed bucket", () => {
    // 2 athletes with stats
    const athlete1Stats = {
      assists: 2,
      saves: 0,
      foulsCommitted: 1,
      yellowCards: 1,
      redCards: 0,
      penaltyMinutes: 2,
    };
    const athlete2Stats = {
      assists: 1,
      saves: 5,
      foulsCommitted: 2,
      yellowCards: 0,
      redCards: 0,
      penaltyMinutes: 0,
    };
    const unattributed = {
      assists: 0,
      saves: 1,
      foulsCommitted: 3,
      yellowCards: 1,
      redCards: 0,
      penaltyMinutes: 2,
    };

    const markers: ShotMarker[] = [
      {
        id: "s1",
        athleteId: "a1",
        athleteName: "A1",
        x: 50,
        y: 20,
        outcome: "goal",
        createdAt: 1,
      },
      {
        id: "s2",
        athleteId: "a1",
        athleteName: "A1",
        x: 50,
        y: 30,
        outcome: "on_target",
        createdAt: 2,
      },
      {
        id: "s3",
        athleteId: "unattributed",
        athleteName: "Team",
        x: 40,
        y: 25,
        outcome: "goal",
        createdAt: 3,
      },
    ];

    const shooting = deriveShooterStats(markers);
    const totalGoals = Object.values(shooting).reduce((sum, s) => sum + s.goals, 0);
    const totalShots = Object.values(shooting).reduce((sum, s) => sum + s.shots, 0);
    const totalAssists =
      athlete1Stats.assists + athlete2Stats.assists + unattributed.assists;
    const totalSaves = athlete1Stats.saves + athlete2Stats.saves + unattributed.saves;
    const totalFouls =
      athlete1Stats.foulsCommitted +
      athlete2Stats.foulsCommitted +
      unattributed.foulsCommitted;
    const totalPIM =
      athlete1Stats.penaltyMinutes +
      athlete2Stats.penaltyMinutes +
      unattributed.penaltyMinutes;

    expect(totalGoals).toBe(2);
    expect(totalShots).toBe(3);
    expect(totalAssists).toBe(3);
    expect(totalSaves).toBe(6);
    expect(totalFouls).toBe(6);
    expect(totalPIM).toBe(4);
  });
});

describe("Sport-Specific Rules & Extensions", () => {
  it("includes valid hockey infraction types", () => {
    expect(HOCKEY_INFRACTIONS).toContain("Tripping");
    expect(HOCKEY_INFRACTIONS).toContain("Slashing");
    expect(HOCKEY_INFRACTIONS).toContain("Roughing");
    expect(HOCKEY_INFRACTIONS).toContain("High-Sticking");
    expect(HOCKEY_INFRACTIONS).toContain("Hooking");
    expect(HOCKEY_INFRACTIONS).toContain("Cross-Checking");
    expect(HOCKEY_INFRACTIONS).toContain("Boarding");
  });

  it("calculates diamond batting average accurately", () => {
    expect(computeBattingAverage(1, 3)).toBe(".333");
    expect(computeBattingAverage(2, 4)).toBe(".500");
    expect(computeBattingAverage(0, 4)).toBe(".000");
    expect(computeBattingAverage(0, 0)).toBe(".---");
    expect(computeBattingAverage(4, 4)).toBe("1.000");
  });

  it("calculates volleyball total points", () => {
    const points = computeVolleyballPoints(12, 3, 4);
    expect(points).toBe(19);
  });

  it("includes varsity tennis flights", () => {
    expect(TENNIS_FLIGHTS).toContain("1st Singles");
    expect(TENNIS_FLIGHTS).toContain("2nd Singles");
    expect(TENNIS_FLIGHTS).toContain("3rd Singles");
    expect(TENNIS_FLIGHTS).toContain("1st Doubles");
    expect(TENNIS_FLIGHTS).toContain("2nd Doubles");
  });
});

describe("Backend Schema Serialization Compatibility", () => {
  const gameId = "game-uuid-123";

  it("serializes invasion payload that strictly satisfies buildStatRows without error", () => {
    const submissions = [
      {
        athleteId: "athlete-uuid-1",
        statFields: {
          goals: 2,
          assists: 1,
          shots: 5,
          saves: 0,
        },
      },
      {
        athleteId: "athlete-uuid-2",
        statFields: {
          goals: 0,
          assists: 0,
          shots: 0,
          saves: 8,
        },
      },
    ];

    const built = buildStatRows("invasion", gameId, submissions);
    expect(built.rows).toHaveLength(2);
    expect(built.rows[0]).toMatchObject({
      gameId,
      athleteId: "athlete-uuid-1",
      goals: 2,
      assists: 1,
      shots: 5,
      saves: 0,
    });
    expect(built.rows[1]).toMatchObject({
      gameId,
      athleteId: "athlete-uuid-2",
      goals: 0,
      assists: 0,
      shots: 0,
      saves: 8,
    });
  });

  it("serializes diamond payload that strictly satisfies buildStatRows without error", () => {
    const submissions = [
      {
        athleteId: "athlete-uuid-1",
        statFields: {
          atBats: 4,
          hits: 2,
          runs: 1,
          rbis: 3,
          walks: 1,
          strikeouts: 1,
        },
      },
    ];

    const built = buildStatRows("diamond", gameId, submissions);
    expect(built.rows).toHaveLength(1);
    expect(built.rows[0]).toMatchObject({
      gameId,
      athleteId: "athlete-uuid-1",
      atBats: 4,
      hits: 2,
      runs: 1,
      rbis: 3,
      walks: 1,
      strikeouts: 1,
    });
  });

  it("serializes volleyball payload that strictly satisfies buildStatRows without error", () => {
    const submissions = [
      {
        athleteId: "athlete-uuid-1",
        statFields: {
          kills: 8,
          assists: 14,
          digs: 5,
          aces: 2,
          blocks: 3,
        },
      },
    ];

    const built = buildStatRows("volleyball", gameId, submissions);
    expect(built.rows).toHaveLength(1);
    expect(built.rows[0]).toMatchObject({
      gameId,
      athleteId: "athlete-uuid-1",
      kills: 8,
      assists: 14,
      digs: 5,
      aces: 2,
      blocks: 3,
    });
  });

  it("serializes tennis payload that strictly satisfies buildStatRows without error", () => {
    const submissions = [
      {
        athleteId: "athlete-uuid-1",
        statFields: {
          matchResult: "win",
          setsWon: 2,
          setsLost: 1,
        },
      },
      {
        athleteId: "athlete-uuid-2",
        statFields: {
          matchResult: "loss",
          setsWon: 0,
          setsLost: 2,
        },
      },
    ];

    const built = buildStatRows("tennis", gameId, submissions);
    expect(built.rows).toHaveLength(2);
    expect(built.rows[0]).toMatchObject({
      gameId,
      athleteId: "athlete-uuid-1",
      matchResult: "win",
      setsWon: 2,
      setsLost: 1,
    });
    expect(built.rows[1]).toMatchObject({
      gameId,
      athleteId: "athlete-uuid-2",
      matchResult: "loss",
      setsWon: 0,
      setsLost: 2,
    });
  });
});

describe("Draft Autosave Serialization", () => {
  it("serializes and deserializes draft state with full fidelity", () => {
    const draft = {
      athleteStates: {
        "athlete-1": {
          isGoalkeeper: true,
          saves: 6,
          goalsAllowed: 1,
          assists: 0,
          foulsCommitted: 0,
          foulsDrawn: 1,
          yellowCards: 0,
          redCards: 0,
          penaltyMinutes: 0,
          infractions: [],
        },
      },
      unattributed: {
        assists: 1,
        saves: 0,
        goalsAllowed: 0,
        foulsCommitted: 2,
        yellowCards: 0,
        redCards: 0,
        penaltyMinutes: 0,
      },
      markers: [
        {
          id: "shot-1",
          athleteId: "athlete-1",
          athleteName: "Jane Doe",
          jerseyNumber: 1,
          x: 48.5,
          y: 22.0,
          outcome: "goal" as ShotOutcome,
          period: "1st Half",
          createdAt: 1700000000,
        },
      ],
      contributorName: "Coach Coach",
      savedAt: 1700000001,
    };

    const serialized = JSON.stringify(draft);
    const restored = JSON.parse(serialized);

    expect(restored.athleteStates["athlete-1"].saves).toBe(6);
    expect(restored.markers).toHaveLength(1);
    expect(restored.markers[0].outcome).toBe("goal");
    expect(restored.contributorName).toBe("Coach Coach");
  });
});
