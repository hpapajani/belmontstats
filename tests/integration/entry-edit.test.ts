import { beforeEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { contributionRecord, game, gameStatInvasion } from "@/schema";
import { submitBoxScore } from "@/lib/db/box-score";
import { resetDb } from "../helpers/db";
import { seedAthlete, seedGame } from "../helpers/seed";

/** T032 — FR-006/FR-027: editing with the same pin corrects the record and preserves history. */
describe("submitBoxScore — edit an existing submission", () => {
  beforeEach(async () => {
    await resetDb();
  });

  it("sets game_status to corrected and appends a second ContributionRecord", async () => {
    const { gameId, teamId } = await seedGame({
      sport: "soccer",
      gender: "boys",
    });
    const athleteId = await seedAthlete(teamId);

    await submitBoxScore({
      gameId,
      contributorName: "J. Smith",
      stats: [{ athleteId, statFields: { goals: 1 } }],
      ipAddress: "127.0.0.1",
    });

    const editResult = await submitBoxScore({
      gameId,
      contributorName: "A. Jones",
      stats: [{ athleteId, statFields: { goals: 2, assists: 1 } }],
      ipAddress: "127.0.0.2",
    });

    expect(editResult.gameStatus).toBe("corrected");

    const [gameRow] = await db.select().from(game).where(eq(game.id, gameId));
    expect(gameRow?.gameStatus).toBe("corrected");

    const statRows = await db
      .select()
      .from(gameStatInvasion)
      .where(eq(gameStatInvasion.gameId, gameId));
    expect(statRows).toHaveLength(1);
    expect(statRows[0]?.goals).toBe(2);
    expect(statRows[0]?.assists).toBe(1);

    const contributions = await db
      .select()
      .from(contributionRecord)
      .where(eq(contributionRecord.gameId, gameId))
      .orderBy(contributionRecord.createdAt);
    expect(contributions).toHaveLength(2);
    expect(contributions[0]?.action).toBe("submit");
    expect(contributions[0]?.contributorName).toBe("J. Smith");
    expect(contributions[1]?.action).toBe("edit");
    expect(contributions[1]?.contributorName).toBe("A. Jones");
  });

  it("stays corrected on a third edit", async () => {
    const { gameId, teamId } = await seedGame({
      sport: "soccer",
      gender: "boys",
    });
    const athleteId = await seedAthlete(teamId);
    const submission = (goals: number) => ({
      gameId,
      contributorName: "J. Smith",
      stats: [{ athleteId, statFields: { goals } }],
      ipAddress: "127.0.0.1",
    });

    await submitBoxScore(submission(1));
    await submitBoxScore(submission(2));
    const third = await submitBoxScore(submission(3));

    expect(third.gameStatus).toBe("corrected");
    const contributions = await db
      .select()
      .from(contributionRecord)
      .where(eq(contributionRecord.gameId, gameId));
    expect(contributions).toHaveLength(3);
  });
});
