import { describe, expect, it } from "vitest";
import {
  computeBattingAverage,
  computeVolleyballPoints,
} from "@/app/entry/[gameId]/field-descriptors";
import { buildStatRows } from "@/lib/db/stat-shapes";
import { StatValidationError } from "@/lib/errors";
import {
  getEffectiveGameStatus,
  canEnterStats,
} from "@/lib/game/effective-status";
import {
  NO_STAT_ENTRY_SPORTS,
  AUTO_SYNCED_SPORTS,
} from "@/config/school.config";

describe("Adversarial Challenge 1: Payload Serialization & Unknown Field Rejection", () => {
  const gameId = "game-adv-100";
  const athleteId = "athlete-uuid-test";

  it("REJECTS unknown or extra fields in invasion payload (fail-fast security)", () => {
    // If a client leaked UI-only fields (e.g. foulsCommitted, penaltyMinutes, infractions) into backend payload
    const leakedPayload = [
      {
        athleteId,
        statFields: {
          goals: 1,
          assists: 1,
          shots: 3,
          saves: 0,
          foulsCommitted: 2, // UI-only field!
        },
      },
    ];

    expect(() => buildStatRows("invasion", gameId, leakedPayload)).toThrow(
      StatValidationError,
    );
  });

  it("REJECTS unknown fields in diamond payload", () => {
    const leakedPayload = [
      {
        athleteId,
        statFields: {
          atBats: 3,
          hits: 1,
          runs: 0,
          rbis: 1,
          walks: 0,
          strikeouts: 1,
          errors: 0, // Not in DIAMOND_FIELDS!
        },
      },
    ];

    expect(() => buildStatRows("diamond", gameId, leakedPayload)).toThrow(
      StatValidationError,
    );
  });

  it("REJECTS unknown fields in volleyball payload", () => {
    const leakedPayload = [
      {
        athleteId,
        statFields: {
          kills: 5,
          assists: 10,
          digs: 4,
          aces: 1,
          blocks: 2,
          points: 8, // Derived, not in VOLLEYBALL_FIELDS!
        },
      },
    ];

    expect(() => buildStatRows("volleyball", gameId, leakedPayload)).toThrow(
      StatValidationError,
    );
  });

  it("ACCEPTS strictly sanitized form payloads for all four sports", () => {
    // Invasion
    const invPayload = [
      {
        athleteId,
        statFields: { goals: 2, assists: 1, shots: 4, saves: 0 },
      },
    ];
    const invRows = buildStatRows("invasion", gameId, invPayload);
    expect(invRows.rows[0]).toMatchObject({
      gameId,
      athleteId,
      goals: 2,
      assists: 1,
      shots: 4,
      saves: 0,
    });

    // Diamond
    const diaPayload = [
      {
        athleteId,
        statFields: {
          atBats: 4,
          hits: 2,
          runs: 1,
          rbis: 2,
          walks: 1,
          strikeouts: 0,
        },
      },
    ];
    const diaRows = buildStatRows("diamond", gameId, diaPayload);
    expect(diaRows.rows[0]).toMatchObject({
      gameId,
      athleteId,
      atBats: 4,
      hits: 2,
      runs: 1,
      rbis: 2,
      walks: 1,
      strikeouts: 0,
    });

    // Volleyball
    const vbPayload = [
      {
        athleteId,
        statFields: { kills: 10, assists: 20, digs: 8, aces: 3, blocks: 2 },
      },
    ];
    const vbRows = buildStatRows("volleyball", gameId, vbPayload);
    expect(vbRows.rows[0]).toMatchObject({
      gameId,
      athleteId,
      kills: 10,
      assists: 20,
      digs: 8,
      aces: 3,
      blocks: 2,
    });

    // Tennis
    const tenPayload = [
      {
        athleteId,
        statFields: { matchResult: "win", setsWon: 2, setsLost: 0 },
      },
    ];
    const tenRows = buildStatRows("tennis", gameId, tenPayload);
    expect(tenRows.rows[0]).toMatchObject({
      gameId,
      athleteId,
      matchResult: "win",
      setsWon: 2,
      setsLost: 0,
    });
  });
});

describe("Adversarial Challenge 2: Diamond Constraints & Batting Average Math", () => {
  it("prevents divide-by-zero NaN on 0 At Bats", () => {
    expect(computeBattingAverage(0, 0)).toBe(".---");
    expect(computeBattingAverage(1, 0)).toBe(".---"); // defensive against 0 AB
    expect(computeBattingAverage(0, 0)).not.toContain("NaN");
  });

  it("formats batting average strings correctly without leading zero", () => {
    expect(computeBattingAverage(0, 4)).toBe(".000");
    expect(computeBattingAverage(1, 4)).toBe(".250");
    expect(computeBattingAverage(1, 3)).toBe(".333");
    expect(computeBattingAverage(2, 3)).toBe(".667");
    expect(computeBattingAverage(4, 4)).toBe("1.000"); // 1.000 keeps the 1
  });

  it("rejects negative numbers and non-integers in diamond stat submissions", () => {
    expect(() =>
      buildStatRows("diamond", "g1", [
        {
          athleteId: "a1",
          statFields: {
            atBats: -1,
            hits: 0,
            runs: 0,
            rbis: 0,
            walks: 0,
            strikeouts: 0,
          },
        },
      ]),
    ).toThrow(StatValidationError);

    expect(() =>
      buildStatRows("diamond", "g1", [
        {
          athleteId: "a1",
          statFields: {
            atBats: 3.5,
            hits: 1,
            runs: 0,
            rbis: 0,
            walks: 0,
            strikeouts: 0,
          },
        },
      ]),
    ).toThrow(StatValidationError);
  });

  it("verifies Hits <= At Bats state updater constraint", () => {
    // Simulating the state update logic in DiamondEntryForm:
    // if updated.hits > updated.atBats, updated.atBats must expand to updated.hits
    function applyUpdate(current: { atBats: number; hits: number }, newHits: number) {
      const updated = { ...current, hits: newHits };
      if (updated.hits > updated.atBats) {
        updated.atBats = updated.hits;
      }
      return updated;
    }

    const state1 = applyUpdate({ atBats: 2, hits: 1 }, 3);
    expect(state1.hits).toBe(3);
    expect(state1.atBats).toBe(3); // auto-expanded
    expect(state1.hits <= state1.atBats).toBe(true);

    const state2 = applyUpdate({ atBats: 4, hits: 1 }, 2);
    expect(state2.hits).toBe(2);
    expect(state2.atBats).toBe(4); // remains 4
    expect(state2.hits <= state2.atBats).toBe(true);
  });
});

describe("Adversarial Challenge 3: Volleyball Set Totals & Math", () => {
  it("computes volleyball total points accurately across boundary values", () => {
    expect(computeVolleyballPoints(0, 0, 0)).toBe(0);
    expect(computeVolleyballPoints(25, 0, 0)).toBe(25);
    expect(computeVolleyballPoints(0, 5, 3)).toBe(8);
    expect(computeVolleyballPoints(15, 4, 6)).toBe(25);
  });

  it("accurately rolls up volleyball team stats without double counting", () => {
    const roster = [
      { kills: 12, assists: 2, digs: 4, aces: 3, blocks: 2 },
      { kills: 8, assists: 25, digs: 6, aces: 1, blocks: 1 },
      { kills: 0, assists: 1, digs: 15, aces: 0, blocks: 0 },
    ];

    const totalKills = roster.reduce((s, p) => s + p.kills, 0);
    const totalAssists = roster.reduce((s, p) => s + p.assists, 0);
    const totalDigs = roster.reduce((s, p) => s + p.digs, 0);
    const totalAces = roster.reduce((s, p) => s + p.aces, 0);
    const totalBlocks = roster.reduce((s, p) => s + p.blocks, 0);

    expect(totalKills).toBe(20);
    expect(totalAssists).toBe(28);
    expect(totalDigs).toBe(25);
    expect(totalAces).toBe(4);
    expect(totalBlocks).toBe(3);
  });

  it("rejects negative or malformed volleyball inputs", () => {
    expect(() =>
      buildStatRows("volleyball", "g1", [
        {
          athleteId: "a1",
          statFields: { kills: -2, assists: 0, digs: 0, aces: 0, blocks: 0 },
        },
      ]),
    ).toThrow(StatValidationError);
  });
});

describe("Adversarial Challenge 4: Tennis Flight Math & Enum Validation", () => {
  it("validates tennis match results and tallying", () => {
    const flights = [
      { flight: "1st Singles", matchResult: "win" as const, setsWon: 2, setsLost: 0 },
      { flight: "2nd Singles", matchResult: "win" as const, setsWon: 2, setsLost: 1 },
      { flight: "3rd Singles", matchResult: "loss" as const, setsWon: 1, setsLost: 2 },
      { flight: "1st Doubles", matchResult: "win" as const, setsWon: 2, setsLost: 0 },
      { flight: "2nd Doubles", matchResult: "loss" as const, setsWon: 0, setsLost: 2 },
    ];

    const teamWins = flights.filter((f) => f.matchResult === "win").length;
    const teamLosses = flights.filter((f) => f.matchResult === "loss").length;

    expect(teamWins).toBe(3);
    expect(teamLosses).toBe(2);
    expect(teamWins + teamLosses).toBe(5);
  });

  it("REJECTS invalid matchResult values like 'draw', 'tie', or empty", () => {
    expect(() =>
      buildStatRows("tennis", "g1", [
        {
          athleteId: "a1",
          statFields: { matchResult: "draw", setsWon: 1, setsLost: 1 },
        },
      ]),
    ).toThrow(StatValidationError);

    expect(() =>
      buildStatRows("tennis", "g1", [
        {
          athleteId: "a1",
          statFields: { matchResult: "tie", setsWon: 1, setsLost: 1 },
        },
      ]),
    ).toThrow(StatValidationError);
  });

  it("defaults missing setsWon / setsLost to 0 without error", () => {
    const built = buildStatRows("tennis", "g1", [
      {
        athleteId: "a1",
        statFields: { matchResult: "win" },
      },
    ]);
    expect(built.rows[0]).toMatchObject({
      matchResult: "win",
      setsWon: 0,
      setsLost: 0,
    });
  });
});

describe("Adversarial Challenge 5: Field Hockey Unblocking & Effective Status", () => {
  it("unblocks field hockey in NO_STAT_ENTRY_SPORTS", () => {
    expect(NO_STAT_ENTRY_SPORTS.has("field_hockey")).toBe(false);
    expect(NO_STAT_ENTRY_SPORTS.size).toBe(0);
  });

  it("evaluates getEffectiveGameStatus correctly for field hockey", () => {
    const pastDate = "2020-01-01";
    const futureDate = "2099-01-01";

    // Past scheduled game -> awaiting_stats (was final_score_only in v2)
    const pastStatus = getEffectiveGameStatus("scheduled", pastDate, "field_hockey");
    expect(pastStatus).toBe("awaiting_stats");

    // Future scheduled game -> scheduled
    const futureStatus = getEffectiveGameStatus("scheduled", futureDate, "field_hockey");
    expect(futureStatus).toBe("scheduled");

    // Submitted game stays stats_submitted
    expect(getEffectiveGameStatus("stats_submitted", pastDate, "field_hockey")).toBe(
      "stats_submitted",
    );
  });

  it("evaluates canEnterStats as true for field hockey awaiting_stats and scheduled", () => {
    expect(canEnterStats("awaiting_stats", "field_hockey")).toBe(true);
    expect(canEnterStats("scheduled", "field_hockey")).toBe(true);
    expect(canEnterStats("stats_submitted", "field_hockey")).toBe(true);
    expect(canEnterStats("corrected", "field_hockey")).toBe(true);
    expect(canEnterStats("final_score_only", "field_hockey")).toBe(false);
    expect(canEnterStats("no_data_available", "field_hockey")).toBe(false);
  });

  it("contrasts field hockey with auto-synced sports which remain no_data_available", () => {
    for (const sport of AUTO_SYNCED_SPORTS) {
      const pastStatus = getEffectiveGameStatus("scheduled", "2020-01-01", sport);
      expect(pastStatus).toBe("no_data_available");
      expect(canEnterStats("no_data_available", sport)).toBe(false);
      expect(canEnterStats("scheduled", sport)).toBe(false);
      expect(canEnterStats("stats_synced", sport)).toBe(true);
    }
  });
});
