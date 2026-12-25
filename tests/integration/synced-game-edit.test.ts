import { beforeEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { gameStatTrackField } from "@/schema"; // was swimming; converted to track 2026-12-12 (legal audit T2.10)
import { submitBoxScore } from "@/lib/db/box-score";
import { syncStatsForTeam } from "@/lib/scraper/stat-sync";
import { EntryNotEligibleError } from "@/lib/errors";
import { resetDb } from "../helpers/db";
import { seedAthlete, seedGame } from "../helpers/seed";

/**
 * T049 (US8, FR-047, contracts/stat-sync.md "Sync vs. edit precedence"):
 * a human edit of a stats_synced game succeeds, stays stats_synced (not
 * corrected), and survives a later re-sync of the same event.
 */
describe("submitBoxScore — editing a stats_synced game", () => {
  beforeEach(async () => {
    await resetDb();
  });

  it("succeeds, keeps status stats_synced, and doesn't wipe another athlete's synced row", async () => {
    const { gameId, teamId } = await seedGame({
      sport: "track",
      gender: "girls",
      gameStatus: "stats_synced",
    });
    const athlete1 = await seedAthlete(teamId, {
      firstName: "Jane",
      lastName: "Doe",
    });
    const athlete2 = await seedAthlete(teamId, {
      firstName: "Sam",
      lastName: "Lee",
    });
    // Simulate the sync already having attached both athletes' results.
    await db.insert(gameStatTrackField).values([
      { gameId, athleteId: athlete1, eventName: "400m Dash", resultType: "time", resultValue: 58.2 },
      { gameId, athleteId: athlete2, eventName: "800m Run", resultType: "time", resultValue: 130.1 },
    ]);

    const result = await submitBoxScore({
      gameId,
      contributorName: "Coach",
      stats: [
        {
          athleteId: athlete1,
          statFields: {
            events: [
              { eventName: "400m Dash", resultType: "time", resultValue: 57.9 },
            ],
          },
        },
      ],
      ipAddress: "127.0.0.1",
    });

    expect(result.gameStatus).toBe("stats_synced");

    const rows = await db
      .select()
      .from(gameStatTrackField)
      .where(eq(gameStatTrackField.gameId, gameId));
    // Athlete1's row corrected...
    const a1Row = rows.find((r) => r.athleteId === athlete1);
    expect(a1Row?.resultValue).toBe(57.9);
    // ...and athlete2's untouched row must still exist (not wiped by a
    // full delete-then-insert-all, which would have destroyed it).
    const a2Row = rows.find((r) => r.athleteId === athlete2);
    expect(a2Row?.resultValue).toBe(130.1);
  });

  it("a later re-sync of the same event does not overwrite the human's correction", async () => {
    const gameDate = "2026-09-20";
    const { gameId, teamId } = await seedGame({
      sport: "track",
      gender: "boys",
      gameStatus: "stats_synced",
      date: gameDate,
    });
    const athleteId = await seedAthlete(teamId, {
      firstName: "Jane",
      lastName: "Doe",
    });
    await db.insert(gameStatTrackField).values({
      gameId,
      athleteId,
      eventName: "400m Dash",
      resultType: "time",
      resultValue: 58.2,
    });

    await submitBoxScore({
      gameId,
      contributorName: "Coach",
      stats: [
        {
          athleteId,
          statFields: {
            events: [{ eventName: "400m Dash", resultType: "time", resultValue: 57.9 }],
          },
        },
      ],
      ipAddress: "127.0.0.1",
    });

    await syncStatsForTeam(teamId, "track", [
      {
        date: gameDate,
        opponent: "Test Opponent",
        athleteResults: [
          {
            athleteName: "Jane Doe",
            eventName: "400m Dash",
            resultValue: 99.9,
            resultType: "time",
          },
        ],
      },
    ]);

    const [row] = await db
      .select()
      .from(gameStatTrackField)
      .where(eq(gameStatTrackField.gameId, gameId));
    expect(row?.resultValue).toBe(57.9);
  });

  it("rejects a submission for a no_data_available auto-synced game", async () => {
    const { gameId, teamId } = await seedGame({
      sport: "cross_country",
      gender: "boys",
      gameStatus: "scheduled",
      date: "2020-01-01",
    });
    const athleteId = await seedAthlete(teamId);

    await expect(
      submitBoxScore({
        gameId,
        contributorName: "Coach",
        stats: [{ athleteId, statFields: { timeSeconds: 1000 } }],
        ipAddress: "127.0.0.1",
      }),
    ).rejects.toThrow(EntryNotEligibleError);
  });
});
