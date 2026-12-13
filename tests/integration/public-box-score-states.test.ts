import { beforeEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { game } from "@/schema";
import { getBoxScoreMeta } from "@/lib/db/box-score-read";
import { submitBoxScore } from "@/lib/db/box-score";
import { resetDb } from "../helpers/db";
import { seedAthlete, seedGame } from "../helpers/seed";

/** T040 — SC-002: every played game shows one of three distinct states, never ambiguous. */
describe("getBoxScoreMeta — status states", () => {
  beforeEach(async () => {
    await resetDb();
  });

  it("shows 'scheduled' for a future game", async () => {
    const { gameId } = await seedGame({
      sport: "soccer",
      gender: "boys",
      gameStatus: "scheduled",
      date: "2099-09-20",
    });
    const meta = await getBoxScoreMeta(gameId);
    expect(meta?.status).toBe("scheduled");
  });

  it("shows 'awaiting_stats' once the date has passed with no submission", async () => {
    const { gameId } = await seedGame({
      sport: "soccer",
      gender: "boys",
      gameStatus: "scheduled",
    });
    // Force the game's date into the past directly, since seedGame's default is fixed.
    await db
      .update(game)
      .set({ date: "2020-01-01" })
      .where(eq(game.id, gameId));

    const meta = await getBoxScoreMeta(gameId);
    expect(meta?.status).toBe("awaiting_stats");
  });

  it("shows 'stats_submitted' after a first submission", async () => {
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

    const meta = await getBoxScoreMeta(gameId);
    expect(meta?.status).toBe("stats_submitted");
  });

  it("shows 'corrected' after an edit", async () => {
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
    await submitBoxScore({
      gameId,
      contributorName: "J. Smith",
      stats: [{ athleteId, statFields: { goals: 2 } }],
      ipAddress: "127.0.0.1",
    });

    const meta = await getBoxScoreMeta(gameId);
    expect(meta?.status).toBe("corrected");
  });

  it("returns null for a nonexistent game", async () => {
    const meta = await getBoxScoreMeta("00000000-0000-0000-0000-000000000000");
    expect(meta).toBeNull();
  });
});
