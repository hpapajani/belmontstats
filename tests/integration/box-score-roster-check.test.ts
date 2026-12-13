import { beforeEach, describe, expect, it } from "vitest";
import { submitBoxScore } from "@/lib/db/box-score";
import { StatValidationError } from "@/lib/errors";
import { resetDb } from "../helpers/db";
import { seedAthlete, seedGame } from "../helpers/seed";

/**
 * Audit F13: a PIN holder must only be able to attach stats to athletes who are
 * on THIS game's team roster, never to any athlete in the database.
 */
describe("submitBoxScore roster check", () => {
  beforeEach(async () => {
    await resetDb();
  });

  const goalStats = { goals: 1, assists: 0, shots: 2, saves: 0 };

  it("accepts an athlete who is on the game's team roster", async () => {
    const { gameId, teamId } = await seedGame({ sport: "soccer", gender: "girls", gameStatus: "awaiting_stats" });
    const athleteId = await seedAthlete(teamId);
    await expect(
      submitBoxScore({ gameId, contributorName: "Crew", stats: [{ athleteId, statFields: goalStats }], ipAddress: "203.0.113.1" }),
    ).resolves.toBeDefined();
  });

  it("rejects an athlete from a different team", async () => {
    const game1 = await seedGame({ sport: "soccer", gender: "girls", gameStatus: "awaiting_stats" });
    const otherTeam = await seedGame({ sport: "soccer", gender: "boys", gameStatus: "awaiting_stats" });
    const outsider = await seedAthlete(otherTeam.teamId);
    await expect(
      submitBoxScore({ gameId: game1.gameId, contributorName: "Crew", stats: [{ athleteId: outsider, statFields: goalStats }], ipAddress: "203.0.113.1" }),
    ).rejects.toThrow(StatValidationError);
  });

  it("rejects an athleteId that is not a valid id", async () => {
    const { gameId } = await seedGame({ sport: "soccer", gender: "girls", gameStatus: "awaiting_stats" });
    await expect(
      submitBoxScore({ gameId, contributorName: "Crew", stats: [{ athleteId: "not-a-uuid", statFields: goalStats }], ipAddress: "203.0.113.1" }),
    ).rejects.toThrow(StatValidationError);
  });
});
