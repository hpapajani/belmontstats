import { beforeEach, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { POST } from "@/app/api/entry/[gameId]/verify-pin/route";
import { resetDb } from "../helpers/db";
import { seedGame } from "../helpers/seed";

function postVerify(gameId: string, pin: unknown): Promise<Response> {
  const request = new NextRequest(
    `http://localhost/api/entry/${gameId}/verify-pin`,
    {
      method: "POST",
      body: JSON.stringify({ pin }),
    },
  );
  return POST(request, { params: Promise.resolve({ gameId }) });
}

describe("POST /api/entry/[gameId]/verify-pin", () => {
  beforeEach(async () => {
    await resetDb();
  });

  it("returns 200 for a correct, unrevoked pin", async () => {
    const { gameId, pin } = await seedGame({ sport: "soccer", gender: "boys" });
    const response = await postVerify(gameId, pin);
    const body = await response.json();
    expect(response.status).toBe(200);
    expect(body.valid).toBe(true);
  });

  it("returns 403 InvalidPinError for a wrong pin", async () => {
    const { gameId } = await seedGame({ sport: "soccer", gender: "boys" });
    const response = await postVerify(gameId, "999999");
    const body = await response.json();
    expect(response.status).toBe(403);
    expect(body.error).toBe("InvalidPinError");
  });

  it("returns 403 for a revoked pin", async () => {
    const { gameId, pin } = await seedGame({
      sport: "soccer",
      gender: "boys",
      pinRevoked: true,
    });
    const response = await postVerify(gameId, pin);
    expect(response.status).toBe(403);
  });

  it("returns 400 for a malformed body", async () => {
    const { gameId } = await seedGame({ sport: "soccer", gender: "boys" });
    const response = await postVerify(gameId, 12345);
    expect(response.status).toBe(400);
  });
});
