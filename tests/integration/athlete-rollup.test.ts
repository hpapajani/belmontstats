import { beforeEach, describe, expect, it } from "vitest";
import { submitBoxScore } from "@/lib/db/box-score";
import { getAthleteSeasonRollup } from "@/lib/rollup";
import { syncStatsForTeam } from "@/lib/scraper/stat-sync";
import { resetDb } from "../helpers/db";
import { addToRoster, seedAthlete, seedGame } from "../helpers/seed";

describe("getAthleteSeasonRollup", () => {
  beforeEach(async () => {
    await resetDb();
  });

  it("single-sport: aggregates stats across both of a team's recorded games", async () => {
    const g1 = await seedGame({
      sport: "soccer",
      gender: "girls",
      gameStatus: "awaiting_stats",
    });
    const athleteId = await seedAthlete(g1.teamId, {
      firstName: "Jane",
      lastName: "Doe",
    });
    const g2 = await seedGame({
      sport: "soccer",
      gender: "girls",
      teamId: g1.teamId,
      gameStatus: "awaiting_stats",
      opponent: "Second Opponent",
    });

    await submitBoxScore({
      gameId: g1.gameId,
      contributorName: "Coach",
      stats: [
        { athleteId, statFields: { goals: 2, assists: 1, shots: 5, saves: 0 } },
      ],
      ipAddress: "127.0.0.1",
    });
    await submitBoxScore({
      gameId: g2.gameId,
      contributorName: "Coach",
      stats: [
        { athleteId, statFields: { goals: 1, assists: 0, shots: 3, saves: 0 } },
      ],
      ipAddress: "127.0.0.1",
    });

    const rollup = await getAthleteSeasonRollup(athleteId);
    expect(rollup).not.toBeNull();
    expect(rollup!.gamesPlayed).toBe(2);
    expect(rollup!.gamesRecorded).toBe(2);
    expect(rollup!.teams).toHaveLength(1);
    expect(rollup!.teams[0]!.summary).toEqual({
      kind: "totals",
      totals: { goals: 3, assists: 1, shots: 8, saves: 0 },
    });
  });

  it("multi-sport: attributes each sport's stats to its own team on one profile", async () => {
    const soccerGame = await seedGame({
      sport: "soccer",
      gender: "girls",
      gameStatus: "awaiting_stats",
    });
    const athleteId = await seedAthlete(soccerGame.teamId, {
      firstName: "Alex",
      lastName: "Multi",
    });
    // Tennis, not Track — Track/Outdoor Track/cross_country are
    // all auto-synced sports as of this feature (FR-031) and can no
    // longer receive a crew's manual submitBoxScore entry at all; this
    // test is about multi-sport attribution generically, not Track
    // specifically (that's covered by the indoor/outdoor Track test below).
    const tennisGame = await seedGame({
      sport: "tennis",
      gender: "girls",
      gameStatus: "awaiting_stats",
    });
    await addToRoster(athleteId, tennisGame.teamId);

    await submitBoxScore({
      gameId: soccerGame.gameId,
      contributorName: "Coach",
      stats: [
        { athleteId, statFields: { goals: 1, assists: 0, shots: 2, saves: 0 } },
      ],
      ipAddress: "127.0.0.1",
    });
    await submitBoxScore({
      gameId: tennisGame.gameId,
      contributorName: "Coach",
      stats: [
        {
          athleteId,
          statFields: { matchResult: "win", setsWon: 2, setsLost: 0 },
        },
      ],
      ipAddress: "127.0.0.1",
    });

    const rollup = await getAthleteSeasonRollup(athleteId);
    expect(rollup).not.toBeNull();
    expect(rollup!.teams).toHaveLength(2);
    expect(rollup!.gamesPlayed).toBe(2);
    expect(rollup!.gamesRecorded).toBe(2);

    const soccer = rollup!.teams.find((t) => t.sport === "soccer");
    const tennis = rollup!.teams.find((t) => t.sport === "tennis");
    expect(soccer?.summary).toEqual({
      kind: "totals",
      totals: { goals: 1, assists: 0, shots: 2, saves: 0 },
    });
    expect(tennis?.summary).toEqual({
      kind: "record",
      wins: 1,
      losses: 0,
      setsWon: 2,
      setsLost: 0,
    });
  });

  it("partial season: states the true X-of-Y rather than presenting a partial record as complete", async () => {
    const g1 = await seedGame({
      sport: "softball",
      gender: "girls",
      gameStatus: "awaiting_stats",
    });
    const athleteId = await seedAthlete(g1.teamId, {
      firstName: "Sam",
      lastName: "Partial",
    });
    // A second game for the same team has been played, but stats were never
    // submitted for it — it must still count toward gamesPlayed.
    await seedGame({
      sport: "softball",
      gender: "girls",
      teamId: g1.teamId,
      gameStatus: "awaiting_stats",
      opponent: "Unrecorded Opponent",
    });

    await submitBoxScore({
      gameId: g1.gameId,
      contributorName: "Coach",
      stats: [{ athleteId, statFields: { atBats: 3, hits: 1 } }],
      ipAddress: "127.0.0.1",
    });

    const rollup = await getAthleteSeasonRollup(athleteId);
    expect(rollup).not.toBeNull();
    expect(rollup!.gamesPlayed).toBe(2);
    expect(rollup!.gamesRecorded).toBe(1);
  });

  // T040 (US3, FR-004): rugby's flat-numeric shape sums across games via
  // the same selectRugbyRows/sumFlatRows path every other flat shape uses.
  it("rugby: sums tries/conversions/penaltyGoals across two games", async () => {
    const g1 = await seedGame({
      sport: "rugby",
      gender: "boys",
      gameStatus: "awaiting_stats",
    });
    const athleteId = await seedAthlete(g1.teamId, {
      firstName: "Sam",
      lastName: "Ruck",
    });
    const g2 = await seedGame({
      sport: "rugby",
      gender: "boys",
      teamId: g1.teamId,
      gameStatus: "awaiting_stats",
      opponent: "Second Opponent",
    });

    await submitBoxScore({
      gameId: g1.gameId,
      contributorName: "Coach",
      stats: [
        { athleteId, statFields: { tries: 2, conversions: 1, penaltyGoals: 0 } },
      ],
      ipAddress: "127.0.0.1",
    });
    await submitBoxScore({
      gameId: g2.gameId,
      contributorName: "Coach",
      stats: [
        { athleteId, statFields: { tries: 1, conversions: 0, penaltyGoals: 2 } },
      ],
      ipAddress: "127.0.0.1",
    });

    const rollup = await getAthleteSeasonRollup(athleteId);
    expect(rollup!.teams[0]!.summary).toEqual({
      kind: "totals",
      totals: { tries: 3, conversions: 1, penaltyGoals: 2 },
    });
  });

  // T016 (US1, FR-002, Acceptance Scenario 2): indoor Track and Outdoor
  // Track are independent SportName values / Team rows — no special-case
  // code exists to combine them, so this just confirms that structural
  // fact holds for a real multi-sport athlete. Both are auto-synced
  // sports (FR-031) — results arrive via syncStatsForTeam, never a
  // crew's manual submitBoxScore entry.
  it("treats indoor Track and Outdoor Track as two independent team memberships, never combined", async () => {
    const indoorGame = await seedGame({
      sport: "track",
      gender: "girls",
      gameStatus: "scheduled",
      seasonType: "winter",
      date: "2027-01-10",
    });
    const athleteId = await seedAthlete(indoorGame.teamId, {
      firstName: "Riley",
      lastName: "Sprinter",
    });
    const outdoorGame = await seedGame({
      sport: "outdoor_track",
      gender: "girls",
      gameStatus: "scheduled",
      seasonType: "spring",
      date: "2027-04-10",
    });
    await addToRoster(athleteId, outdoorGame.teamId);

    await syncStatsForTeam(indoorGame.teamId, "track", [
      {
        date: "2027-01-10",
        opponent: "Test Opponent",
        athleteResults: [
          {
            athleteName: "Riley Sprinter",
            eventName: "55m",
            resultValue: 7.2,
            resultType: "time",
          },
        ],
      },
    ]);
    await syncStatsForTeam(outdoorGame.teamId, "outdoor_track", [
      {
        date: "2027-04-10",
        opponent: "Test Opponent",
        athleteResults: [
          {
            athleteName: "Riley Sprinter",
            eventName: "100m",
            resultValue: 12.9,
            resultType: "time",
          },
        ],
      },
    ]);

    const rollup = await getAthleteSeasonRollup(athleteId);
    expect(rollup).not.toBeNull();
    expect(rollup!.teams).toHaveLength(2);
    expect(rollup!.teams.map((t) => t.teamId).sort()).toEqual(
      [indoorGame.teamId, outdoorGame.teamId].sort(),
    );

    const indoor = rollup!.teams.find((t) => t.sport === "track");
    const outdoor = rollup!.teams.find((t) => t.sport === "outdoor_track");
    expect(indoor?.summary.kind).toBe("log");
    expect(outdoor?.summary.kind).toBe("log");
    if (indoor?.summary.kind === "log" && outdoor?.summary.kind === "log") {
      expect(indoor.summary.entries).toHaveLength(1);
      expect(outdoor.summary.entries).toHaveLength(1);
      expect(indoor.summary.entries[0]?.eventName).toBe("55m");
      expect(outdoor.summary.entries[0]?.eventName).toBe("100m");
    }
  });

  it("returns null for an athlete that doesn't exist", async () => {
    const rollup = await getAthleteSeasonRollup(
      "00000000-0000-0000-0000-000000000000",
    );
    expect(rollup).toBeNull();
  });
});
