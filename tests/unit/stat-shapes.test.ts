import { describe, expect, it } from "vitest";
import { buildStatRows } from "@/lib/db/stat-shapes";
import { StatValidationError } from "@/lib/errors";

const GAME_ID = "game-1";
const ATHLETE_ID = "athlete-1";

describe("buildStatRows", () => {
  it("invasion: defaults missing fields to 0 and rejects unknown fields", () => {
    const { rows } = buildStatRows("invasion", GAME_ID, [
      { athleteId: ATHLETE_ID, statFields: { goals: 2, assists: 1 } },
    ]);
    expect(rows).toEqual([
      {
        gameId: GAME_ID,
        athleteId: ATHLETE_ID,
        goals: 2,
        assists: 1,
        shots: 0,
        saves: 0,
      },
    ]);

    expect(() =>
      buildStatRows("invasion", GAME_ID, [
        { athleteId: ATHLETE_ID, statFields: { touchdowns: 1 } },
      ]),
    ).toThrow(StatValidationError);
  });

  it("invasion: rejects negative and non-integer values", () => {
    expect(() =>
      buildStatRows("invasion", GAME_ID, [
        { athleteId: ATHLETE_ID, statFields: { goals: -1 } },
      ]),
    ).toThrow(StatValidationError);
    expect(() =>
      buildStatRows("invasion", GAME_ID, [
        { athleteId: ATHLETE_ID, statFields: { goals: 1.5 } },
      ]),
    ).toThrow(StatValidationError);
  });

  it("rugby: defaults missing fields to 0, all-zero submission succeeds (Edge Cases)", () => {
    const { rows } = buildStatRows("rugby", GAME_ID, [
      { athleteId: ATHLETE_ID, statFields: {} },
    ]);
    expect(rows).toEqual([
      {
        gameId: GAME_ID,
        athleteId: ATHLETE_ID,
        tries: 0,
        conversions: 0,
        penaltyGoals: 0,
      },
    ]);
  });

  it("rugby: rejects negative and unknown fields", () => {
    expect(() =>
      buildStatRows("rugby", GAME_ID, [
        { athleteId: ATHLETE_ID, statFields: { tries: -1 } },
      ]),
    ).toThrow(StatValidationError);
    expect(() =>
      buildStatRows("rugby", GAME_ID, [
        { athleteId: ATHLETE_ID, statFields: { touchdowns: 1 } },
      ]),
    ).toThrow(StatValidationError);
  });

  it("tennis: validates the matchResult enum", () => {
    const { rows } = buildStatRows("tennis", GAME_ID, [
      {
        athleteId: ATHLETE_ID,
        statFields: { setsWon: 2, setsLost: 1, matchResult: "win" },
      },
    ]);
    expect(rows[0]).toMatchObject({ matchResult: "win" });

    expect(() =>
      buildStatRows("tennis", GAME_ID, [
        { athleteId: ATHLETE_ID, statFields: { matchResult: "forfeit" } },
      ]),
    ).toThrow(StatValidationError);
  });

  it("trackAndField: builds one row per event and requires a non-empty events array", () => {
    const { rows } = buildStatRows("trackAndField", GAME_ID, [
      {
        athleteId: ATHLETE_ID,
        statFields: {
          events: [
            {
              eventName: "100m",
              resultType: "time",
              resultValue: 12.4,
              place: 3,
            },
            {
              eventName: "Long Jump",
              resultType: "distance",
              resultValue: 5.8,
            },
          ],
        },
      },
    ]);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({
      eventName: "100m",
      resultValue: 12.4,
      place: 3,
    });
    expect(rows[1]?.place).toBeUndefined();

    expect(() =>
      buildStatRows("trackAndField", GAME_ID, [
        { athleteId: ATHLETE_ID, statFields: { events: [] } },
      ]),
    ).toThrow(StatValidationError);
  });

  it("crossCountry: requires a positive time", () => {
    expect(() =>
      buildStatRows("crossCountry", GAME_ID, [
        { athleteId: ATHLETE_ID, statFields: { timeSeconds: 0 } },
      ]),
    ).toThrow(StatValidationError);
  });

  // T008 (IRON RULE, docs/v2/v2-eng-review.md): every remaining shape
  // (invasion, volleyball, diamond, crossCountry, tennis, trackAndField)
  // still resolves correctly after wrestling/golf/
  // track_and_field's removal — invasion/tennis/trackAndField/crossCountry
  // are already exercised above; volleyball/diamond below.
  describe("T008 regression: unaffected shapes still resolve", () => {
    it("volleyball", () => {
      const { rows } = buildStatRows("volleyball", GAME_ID, [
        { athleteId: ATHLETE_ID, statFields: { kills: 5, aces: 2 } },
      ]);
      expect(rows).toEqual([
        {
          gameId: GAME_ID,
          athleteId: ATHLETE_ID,
          kills: 5,
          assists: 0,
          digs: 0,
          aces: 2,
          blocks: 0,
        },
      ]);
    });

    it("diamond", () => {
      const { rows } = buildStatRows("diamond", GAME_ID, [
        { athleteId: ATHLETE_ID, statFields: { atBats: 4, hits: 2, runs: 1 } },
      ]);
      expect(rows[0]).toMatchObject({ atBats: 4, hits: 2, runs: 1 });
    });
  });
});
