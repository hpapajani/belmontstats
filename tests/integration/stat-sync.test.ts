import { beforeEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { db } from "@/lib/db/client";
import {
  contributionRecord,
  game,
  gameStatCrossCountry,
  gameStatTrackField,
} from "@/schema";
import { syncStatsForTeam } from "@/lib/scraper/stat-sync";
import type { ExternalStatResult } from "@/lib/scraper/types";
import { resetDb } from "../helpers/db";
import { seedAthlete, seedGame } from "../helpers/seed";

/** T046 (US8, SC-013, FR-027/028): a fake ExternalStatSource's results attach-only, never create a Game. */
describe("syncStatsForTeam", () => {
  beforeEach(async () => {
    await resetDb();
  });

  // Was a swim + dive test; converted to track 2026-12-12 (legal audit T2.10).
  it("attaches a matching track time + field mark and sets stats_synced; skips a non-matching one without creating a Game", async () => {
    const { gameId, teamId } = await seedGame({
      sport: "track",
      gender: "girls",
      gameStatus: "scheduled",
      opponent: "Test Opponent",
      date: "2026-09-20",
    });
    await seedAthlete(teamId, { firstName: "Jane", lastName: "Doe" });

    const results: ExternalStatResult[] = [
      {
        date: "2026-09-20",
        opponent: "Test Opponent",
        athleteResults: [
          {
            athleteName: "Jane Doe",
            eventName: "400m Dash",
            resultValue: 58.2,
            resultType: "time",
          },
          {
            athleteName: "Jane Doe",
            eventName: "Long Jump",
            resultValue: 16.5,
            resultType: "distance",
          },
        ],
      },
      {
        date: "2026-09-27",
        opponent: "No Matching Game",
        athleteResults: [
          { athleteName: "Jane Doe", eventName: "400m Dash", resultValue: 60, resultType: "time" },
        ],
      },
    ];

    const summary = await syncStatsForTeam(teamId, "track", results);

    expect(summary.attached).toBe(2);
    expect(summary.skippedNoMatch).toBe(1);

    const [updatedGame] = await db.select().from(game).where(eq(game.id, gameId));
    expect(updatedGame?.gameStatus).toBe("stats_synced");

    const trackRows = await db
      .select()
      .from(gameStatTrackField)
      .where(eq(gameStatTrackField.gameId, gameId));
    expect(trackRows).toHaveLength(2);
    const byEvent = Object.fromEntries(trackRows.map((r) => [r.eventName, r]));
    expect(byEvent["400m Dash"]?.resultValue).toBe(58.2);
    expect(byEvent["400m Dash"]?.resultType).toBe("time");
    expect(byEvent["Long Jump"]?.resultValue).toBe(16.5);
    expect(byEvent["Long Jump"]?.resultType).toBe("distance");

    const allGames = await db.select().from(game);
    expect(allGames).toHaveLength(1); // the non-matching result created no Game
  });

  it("creates a Game when createGameIfMissing is true and no match exists (Phase 8: cross country has no MaxPreps page)", async () => {
    const { teamId } = await seedGame({
      sport: "cross_country",
      gender: "boys",
      gameStatus: "scheduled",
      date: "2026-09-01", // unrelated seed game — different date than the result below
    });
    const athleteId = await seedAthlete(teamId, {
      firstName: "New",
      lastName: "Meet",
    });

    const results: ExternalStatResult[] = [
      {
        date: "2026-10-15",
        opponent: "Never-Scheduled Invitational",
        athleteResults: [
          { athleteName: "New Meet", eventName: "5K", resultValue: 990 },
        ],
      },
    ];

    const summary = await syncStatsForTeam(teamId, "cross_country", results, {
      createGameIfMissing: true,
    });

    expect(summary.gamesCreated).toBe(1);
    expect(summary.attached).toBe(1);
    expect(summary.skippedNoMatch).toBe(0);

    const allGames = await db.select().from(game);
    expect(allGames).toHaveLength(2); // the seeded game + the newly created one

    const createdGame = allGames.find((g) => g.date === "2026-10-15");
    expect(createdGame?.opponent).toBe("Never-Scheduled Invitational");
    expect(createdGame?.gameStatus).toBe("stats_synced");

    const rows = await db
      .select()
      .from(gameStatCrossCountry)
      .where(eq(gameStatCrossCountry.gameId, createdGame!.id));
    expect(rows).toHaveLength(1);
    expect(rows[0]?.athleteId).toBe(athleteId);
  });

  it("logs and skips an unmatched athlete name without failing the rest of the batch", async () => {
    const { gameId, teamId } = await seedGame({
      sport: "cross_country",
      gender: "boys",
      gameStatus: "scheduled",
      date: "2026-10-01",
    });
    const athleteId = await seedAthlete(teamId, {
      firstName: "Known",
      lastName: "Runner",
    });

    const results: ExternalStatResult[] = [
      {
        date: "2026-10-01",
        opponent: "Test Opponent",
        athleteResults: [
          { athleteName: "Known Runner", eventName: "5K", resultValue: 1020 },
          { athleteName: "Nobody On Roster", eventName: "5K", resultValue: 1100 },
        ],
      },
    ];

    const summary = await syncStatsForTeam(teamId, "cross_country", results);
    expect(summary.attached).toBe(1);
    expect(summary.skippedUnmatchedAthletes).toBe(1);

    const rows = await db
      .select()
      .from(gameStatCrossCountry)
      .where(eq(gameStatCrossCountry.gameId, gameId));
    expect(rows).toHaveLength(1);
    expect(rows[0]?.athleteId).toBe(athleteId);
  });

  it("does not overwrite a row for a game a human has already edited (sync vs. edit precedence)", async () => {
    const { gameId, teamId } = await seedGame({
      sport: "cross_country",
      gender: "boys",
      gameStatus: "stats_synced",
      date: "2026-09-20",
    });
    await seedAthlete(teamId, { firstName: "Jane", lastName: "Doe" });
    // Sync writes an initial row.
    await syncStatsForTeam(teamId, "cross_country", [
      {
        date: "2026-09-20",
        opponent: "Test Opponent",
        athleteResults: [
          { athleteName: "Jane Doe", eventName: "5K", resultValue: 58.2, resultType: "time" },
        ],
      },
    ]);
    // Simulate a human correction via the FR-047 edit flow.
    await db.insert(contributionRecord).values({
      gameId,
      contributorName: "Coach",
      action: "edit",
      resource: gameId,
      ipAddress: "127.0.0.1",
    });
    await db
      .update(gameStatCrossCountry)
      .set({ timeSeconds: 57.9 })
      .where(eq(gameStatCrossCountry.gameId, gameId));

    // A later re-sync of the same event must NOT overwrite the human's correction.
    await syncStatsForTeam(teamId, "cross_country", [
      {
        date: "2026-09-20",
        opponent: "Test Opponent",
        athleteResults: [
          { athleteName: "Jane Doe", eventName: "5K", resultValue: 99.9, resultType: "time" },
        ],
      },
    ]);

    const rows = await db
      .select()
      .from(gameStatCrossCountry)
      .where(eq(gameStatCrossCountry.gameId, gameId));
    expect(rows[0]?.timeSeconds).toBe(57.9);
  });

  it("does not overwrite a row an admin entered as a FIRST entry (action 'submit') either", async () => {
    const { gameId, teamId } = await seedGame({
      sport: "cross_country",
      gender: "boys",
      gameStatus: "stats_synced",
      date: "2026-09-20",
    });
    await seedAthlete(teamId, { firstName: "Jane", lastName: "Doe" });
    await syncStatsForTeam(teamId, "cross_country", [
      { date: "2026-09-20", opponent: "Test Opponent", athleteResults: [{ athleteName: "Jane Doe", eventName: "5K", resultValue: 58.2, resultType: "time" }] },
    ]);
    // What the admin override writes on a first entry.
    await db.insert(contributionRecord).values({ gameId, contributorName: "Admin", action: "submit", resource: gameId, ipAddress: "127.0.0.1" });
    await db.update(gameStatCrossCountry).set({ timeSeconds: 57.9 }).where(eq(gameStatCrossCountry.gameId, gameId));
    await syncStatsForTeam(teamId, "cross_country", [
      { date: "2026-09-20", opponent: "Test Opponent", athleteResults: [{ athleteName: "Jane Doe", eventName: "5K", resultValue: 99.9, resultType: "time" }] },
    ]);
    const rows = await db.select().from(gameStatCrossCountry).where(eq(gameStatCrossCountry.gameId, gameId));
    expect(rows[0]?.timeSeconds).toBe(57.9);
  });
});
