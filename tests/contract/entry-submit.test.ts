import { beforeEach, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { POST } from "@/app/api/entry/[gameId]/route";
import { resetDb } from "../helpers/db";
import { seedAthlete, seedGame } from "../helpers/seed";

/** T029 — exercises the route handler directly (standard for Next.js Route Handler tests). */
function postEntry(gameId: string, body: unknown): Promise<Response> {
  const request = new NextRequest(`http://localhost/api/entry/${gameId}`, {
    method: "POST",
    body: JSON.stringify(body),
  });
  return POST(request, { params: Promise.resolve({ gameId }) });
}

describe("POST /api/entry/[gameId]", () => {
  beforeEach(async () => {
    await resetDb();
  });

  it("rejects a malformed body with 400", async () => {
    const { gameId } = await seedGame({ sport: "soccer", gender: "boys" });
    const response = await postEntry(gameId, { pin: "123456" });
    expect(response.status).toBe(400);
  });

  it("rejects a wrong pin with 403 InvalidPinError", async () => {
    const { gameId } = await seedGame({
      sport: "soccer",
      gender: "boys",
      pin: "123456",
    });
    const response = await postEntry(gameId, {
      pin: "999999",
      contributorName: "J. Smith",
      stats: [
        {
          athleteId: "00000000-0000-0000-0000-000000000000",
          statFields: { goals: 1 },
        },
      ],
    });
    const body = await response.json();
    expect(response.status).toBe(403);
    expect(body.error).toBe("InvalidPinError");
  });

  it("rejects a revoked pin with 403 InvalidPinError", async () => {
    const { gameId, teamId, pin } = await seedGame({
      sport: "soccer",
      gender: "boys",
      pinRevoked: true,
    });
    const athleteId = await seedAthlete(teamId);
    const response = await postEntry(gameId, {
      pin,
      contributorName: "J. Smith",
      stats: [{ athleteId, statFields: { goals: 1 } }],
    });
    expect(response.status).toBe(403);
  });

  it("rejects an empty stats array with 400 EmptySubmissionError", async () => {
    const { gameId, pin } = await seedGame({ sport: "soccer", gender: "boys" });
    const response = await postEntry(gameId, {
      pin,
      contributorName: "J. Smith",
      stats: [],
    });
    const body = await response.json();
    expect(response.status).toBe(400);
    expect(body.error).toBe("EmptySubmissionError");
  });

  it("rejects an invalid stat value with 400 StatValidationError", async () => {
    const { gameId, teamId, pin } = await seedGame({
      sport: "soccer",
      gender: "boys",
    });
    const athleteId = await seedAthlete(teamId);
    const response = await postEntry(gameId, {
      pin,
      contributorName: "J. Smith",
      stats: [{ athleteId, statFields: { goals: -1 } }],
    });
    const body = await response.json();
    expect(response.status).toBe(400);
    expect(body.error).toBe("StatValidationError");
  });

  it("rejects an unknown stat field with 400 StatValidationError", async () => {
    const { gameId, teamId, pin } = await seedGame({
      sport: "soccer",
      gender: "boys",
    });
    const athleteId = await seedAthlete(teamId);
    const response = await postEntry(gameId, {
      pin,
      contributorName: "J. Smith",
      stats: [{ athleteId, statFields: { touchdowns: 1 } }],
    });
    expect(response.status).toBe(400);
  });

  it("accepts a valid submission and returns gameStatus + contributionId", async () => {
    const { gameId, teamId, pin } = await seedGame({
      sport: "soccer",
      gender: "boys",
    });
    const athleteId = await seedAthlete(teamId);
    const response = await postEntry(gameId, {
      pin,
      contributorName: "J. Smith",
      stats: [{ athleteId, statFields: { goals: 2, assists: 1 } }],
    });
    const body = await response.json();
    expect(response.status).toBe(200);
    expect(body.gameId).toBe(gameId);
    expect(body.gameStatus).toBe("stats_submitted");
    expect(body.contributionId).toBeTruthy();
  });
});
