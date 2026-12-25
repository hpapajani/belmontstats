import { beforeEach, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { POST } from "@/app/api/entry/[gameId]/route";
import { resetDb } from "../helpers/db";
import { seedAthlete, seedGame } from "../helpers/seed";

/** T039 (US3, FR-004): rugby box score via the same entry route every sport uses. */
function postEntry(gameId: string, body: unknown): Promise<Response> {
  const request = new NextRequest(`http://localhost/api/entry/${gameId}`, {
    method: "POST",
    body: JSON.stringify(body),
  });
  return POST(request, { params: Promise.resolve({ gameId }) });
}

describe("POST /api/entry/[gameId] — rugby", () => {
  beforeEach(async () => {
    await resetDb();
  });

  it("accepts tries/conversions/penaltyGoals and returns stats_submitted", async () => {
    const { gameId, teamId, pin } = await seedGame({
      sport: "rugby",
      gender: "boys",
    });
    const athleteId = await seedAthlete(teamId);
    const response = await postEntry(gameId, {
      pin,
      contributorName: "J. Smith",
      stats: [
        {
          athleteId,
          statFields: { tries: 2, conversions: 1, penaltyGoals: 0 },
        },
      ],
    });
    const body = await response.json();
    expect(response.status).toBe(200);
    expect(body.gameStatus).toBe("stats_submitted");
  });

  // Edge Cases (spec.md): a rugby game with no scoring at all still saves successfully.
  it("accepts an all-zero submission (scoreless draw)", async () => {
    const { gameId, teamId, pin } = await seedGame({
      sport: "rugby",
      gender: "girls",
    });
    const athleteId = await seedAthlete(teamId);
    const response = await postEntry(gameId, {
      pin,
      contributorName: "J. Smith",
      stats: [{ athleteId, statFields: {} }],
    });
    const body = await response.json();
    expect(response.status).toBe(200);
    expect(body.gameStatus).toBe("stats_submitted");
  });

  it("rejects a negative field with 400 StatValidationError", async () => {
    const { gameId, teamId, pin } = await seedGame({
      sport: "rugby",
      gender: "boys",
    });
    const athleteId = await seedAthlete(teamId);
    const response = await postEntry(gameId, {
      pin,
      contributorName: "J. Smith",
      stats: [{ athleteId, statFields: { tries: -1 } }],
    });
    const body = await response.json();
    expect(response.status).toBe(400);
    expect(body.error).toBe("StatValidationError");
  });

  it("a correction is marked corrected, same as every other sport", async () => {
    const { gameId, teamId, pin } = await seedGame({
      sport: "rugby",
      gender: "boys",
    });
    const athleteId = await seedAthlete(teamId);
    await postEntry(gameId, {
      pin,
      contributorName: "J. Smith",
      stats: [{ athleteId, statFields: { tries: 1 } }],
    });
    const response = await postEntry(gameId, {
      pin,
      contributorName: "J. Smith",
      stats: [{ athleteId, statFields: { tries: 2 } }],
    });
    const body = await response.json();
    expect(body.gameStatus).toBe("corrected");
  });
});
