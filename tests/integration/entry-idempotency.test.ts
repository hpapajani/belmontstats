import { beforeEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { gameStatInvasion } from "@/schema";
import { submitBoxScore } from "@/lib/db/box-score";
import { resetDb } from "../helpers/db";
import { seedAthlete, seedGame } from "../helpers/seed";

/** T031 — FR-011/SC-004: a double-click or retried request must never duplicate rows. */
describe("submitBoxScore — double-submit idempotency", () => {
  beforeEach(async () => {
    await resetDb();
  });

  it("produces exactly one stat row per athlete across two identical submissions", async () => {
    const { gameId, teamId } = await seedGame({
      sport: "soccer",
      gender: "boys",
    });
    const athleteId = await seedAthlete(teamId);
    const submission = {
      gameId,
      contributorName: "J. Smith",
      stats: [{ athleteId, statFields: { goals: 2, assists: 1 } }],
      ipAddress: "127.0.0.1",
    };

    // allSettled: two truly concurrent submissions can make one hit a
    // transient unique-constraint conflict that the retry-once logic
    // resolves — what matters here is the final state, not that both
    // individual calls resolved without ever retrying.
    await Promise.allSettled([
      submitBoxScore(submission),
      submitBoxScore(submission),
    ]);

    const rows = await db
      .select()
      .from(gameStatInvasion)
      .where(eq(gameStatInvasion.gameId, gameId));
    expect(rows).toHaveLength(1);
    expect(rows[0]?.goals).toBe(2);
  });

  it("produces exactly one stat row across two sequential identical submissions", async () => {
    const { gameId, teamId } = await seedGame({
      sport: "soccer",
      gender: "boys",
    });
    const athleteId = await seedAthlete(teamId);
    const submission = {
      gameId,
      contributorName: "J. Smith",
      stats: [{ athleteId, statFields: { goals: 3 } }],
      ipAddress: "127.0.0.1",
    };

    await submitBoxScore(submission);
    await submitBoxScore(submission);

    const rows = await db
      .select()
      .from(gameStatInvasion)
      .where(eq(gameStatInvasion.gameId, gameId));
    expect(rows).toHaveLength(1);
    expect(rows[0]?.goals).toBe(3);
  });
});
