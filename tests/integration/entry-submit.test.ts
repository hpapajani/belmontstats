import { beforeEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { contributionRecord, gameStatInvasion } from "@/schema";
import { submitBoxScore } from "@/lib/db/box-score";
import { resetDb } from "../helpers/db";
import { seedAthlete, seedGame } from "../helpers/seed";

/** T030 — full submit → DB write → game_status transition. */
describe("submitBoxScore — full submission", () => {
  beforeEach(async () => {
    await resetDb();
  });

  it("writes stat rows and transitions an unplayed game to stats_submitted", async () => {
    const { gameId, teamId } = await seedGame({
      sport: "soccer",
      gender: "boys",
      gameStatus: "awaiting_stats",
    });
    const athleteId = await seedAthlete(teamId, {
      firstName: "Jane",
      lastName: "Doe",
    });

    const result = await submitBoxScore({
      gameId,
      contributorName: "J. Smith",
      stats: [{ athleteId, statFields: { goals: 2, assists: 1 } }],
      ipAddress: "127.0.0.1",
    });

    expect(result.gameStatus).toBe("stats_submitted");

    const [statRow] = await db
      .select()
      .from(gameStatInvasion)
      .where(eq(gameStatInvasion.gameId, gameId));
    expect(statRow?.goals).toBe(2);
    expect(statRow?.assists).toBe(1);
    expect(statRow?.shots).toBe(0);

    const [contribution] = await db
      .select()
      .from(contributionRecord)
      .where(eq(contributionRecord.gameId, gameId));
    expect(contribution?.action).toBe("submit");
    expect(contribution?.contributorName).toBe("J. Smith");
    expect(contribution?.ipAddress).toBe("127.0.0.1");
    expect(contribution?.resource).toBe(gameId);
  });

  it("writes multiple athletes' rows from one submission", async () => {
    const { gameId, teamId } = await seedGame({
      sport: "soccer",
      gender: "boys",
    });
    const athlete1 = await seedAthlete(teamId, { firstName: "A" });
    const athlete2 = await seedAthlete(teamId, { firstName: "B" });

    await submitBoxScore({
      gameId,
      contributorName: "J. Smith",
      stats: [
        { athleteId: athlete1, statFields: { goals: 1 } },
        { athleteId: athlete2, statFields: { goals: 0, saves: 5 } },
      ],
      ipAddress: "127.0.0.1",
    });

    const rows = await db
      .select()
      .from(gameStatInvasion)
      .where(eq(gameStatInvasion.gameId, gameId));
    expect(rows).toHaveLength(2);
  });
});
