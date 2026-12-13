import { describe, expect, it } from "vitest";
import {
  buildAthleteSeasonRollup,
  countGamesPlayed,
  sumFlatRows,
  type TeamRollup,
} from "@/lib/rollup";

describe("countGamesPlayed", () => {
  it("excludes games that haven't happened yet, counts everything else", () => {
    const games = [
      { status: "scheduled" as const, date: "2099-01-01" },
      { status: "scheduled" as const, date: "2020-01-01" },
      { status: "stats_submitted" as const, date: "2020-01-01" },
      { status: "corrected" as const, date: "2020-01-01" },
    ];
    expect(countGamesPlayed(games, "soccer")).toBe(3);
  });

  it("returns 0 for an all-future schedule", () => {
    const games = [{ status: "scheduled" as const, date: "2099-01-01" }];
    expect(countGamesPlayed(games, "soccer")).toBe(0);
  });
});

describe("sumFlatRows", () => {
  it("sums numeric fields across games", () => {
    const rows = [
      { goals: 2, assists: 1 },
      { goals: 1, assists: 0 },
    ];
    expect(sumFlatRows(rows, ["goals", "assists"])).toEqual({
      goals: 3,
      assists: 1,
    });
  });

  it("returns zeroed totals with no rows", () => {
    expect(sumFlatRows([], ["goals", "assists"])).toEqual({
      goals: 0,
      assists: 0,
    });
  });
});

describe("buildAthleteSeasonRollup", () => {
  const athleteInfo = {
    athleteId: "a1",
    firstName: "Jane",
    lastName: "Doe",
  };

  it("single-sport: reports the one team's X-of-Y count", () => {
    const teams: TeamRollup[] = [
      {
        teamId: "t1",
        sport: "soccer",
        gender: "girls",
        shape: "invasion",
        gamesPlayed: 2,
        gamesRecorded: 2,
        summary: {
          kind: "totals",
          totals: { goals: 3, assists: 1, shots: 5, saves: 0 },
        },
      },
    ];
    const rollup = buildAthleteSeasonRollup(athleteInfo, teams);
    expect(rollup.gamesPlayed).toBe(2);
    expect(rollup.gamesRecorded).toBe(2);
    expect(rollup.teams).toHaveLength(1);
  });

  it("multi-sport: aggregates across teams while keeping each attributed separately", () => {
    const teams: TeamRollup[] = [
      {
        teamId: "t1",
        sport: "soccer",
        gender: "girls",
        shape: "invasion",
        gamesPlayed: 3,
        gamesRecorded: 3,
        summary: {
          kind: "totals",
          totals: { goals: 4, assists: 2, shots: 10, saves: 0 },
        },
      },
      {
        teamId: "t2",
        sport: "track",
        gender: "girls",
        shape: "trackAndField",
        gamesPlayed: 2,
        gamesRecorded: 2,
        summary: { kind: "log", entries: [] },
      },
    ];
    const rollup = buildAthleteSeasonRollup(athleteInfo, teams);
    expect(rollup.gamesPlayed).toBe(5);
    expect(rollup.gamesRecorded).toBe(5);
    expect(rollup.teams.map((t) => t.sport)).toEqual(["soccer", "track"]);
  });

  it("partial season: gamesRecorded stays below gamesPlayed rather than being presented as complete", () => {
    const teams: TeamRollup[] = [
      {
        teamId: "t1",
        sport: "soccer",
        gender: "boys",
        shape: "invasion",
        gamesPlayed: 4,
        gamesRecorded: 2,
        summary: {
          kind: "totals",
          totals: { goals: 1, assists: 0, shots: 2, saves: 0 },
        },
      },
    ];
    const rollup = buildAthleteSeasonRollup(athleteInfo, teams);
    expect(rollup.gamesPlayed).toBe(4);
    expect(rollup.gamesRecorded).toBe(2);
  });
});
