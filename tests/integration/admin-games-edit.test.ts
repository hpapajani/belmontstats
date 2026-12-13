import { beforeEach, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { contributionRecord, game } from "@/schema";
import { buildSessionCookieValue } from "@/lib/auth/admin-session";
import { PATCH as editGameRoute } from "@/app/api/admin/games/[gameId]/route";
import { resetDb } from "../helpers/db";
import { seedGame } from "../helpers/seed";

function patchGame(
  gameId: string,
  body: Record<string, unknown>,
  cookieValue?: string,
): Promise<Response> {
  const headers: HeadersInit = { "Content-Type": "application/json" };
  if (cookieValue !== undefined) {
    headers["cookie"] = `admin_session=${cookieValue}`;
  }
  const request = new NextRequest(`http://localhost/api/admin/games/${gameId}`, {
    method: "PATCH",
    headers,
    body: JSON.stringify(body),
  });
  return editGameRoute(request, { params: Promise.resolve({ gameId }) });
}

describe("PATCH /api/admin/games/[gameId]", () => {
  beforeEach(async () => {
    await resetDb();
  });

  it("rejects a request with no session cookie", async () => {
    const { gameId } = await seedGame({ sport: "soccer", gender: "boys" });
    const response = await patchGame(gameId, { opponent: "Weston" });
    expect(response.status).toBe(401);
  });

  it("updates opponent/date/homeAway and writes an audit entry (FR-002, FR-018)", async () => {
    const { gameId } = await seedGame({ sport: "soccer", gender: "boys" });

    const response = await patchGame(
      gameId,
      { opponent: "Weston", date: "2026-10-15", homeAway: "away" },
      buildSessionCookieValue(),
    );
    expect(response.status).toBe(200);

    const [row] = await db.select().from(game).where(eq(game.id, gameId));
    expect(row?.opponent).toBe("Weston");
    expect(row?.date).toBe("2026-10-15");
    expect(row?.homeAway).toBe("away");

    const records = await db
      .select()
      .from(contributionRecord)
      .where(eq(contributionRecord.gameId, gameId));
    expect(records.some((r) => r.action === "edit")).toBe(true);
  });

  it("rejects a blank opponent with an inline error, no partial save (FR-004)", async () => {
    const { gameId } = await seedGame({
      sport: "soccer",
      gender: "boys",
      opponent: "Original Opponent",
    });

    const response = await patchGame(
      gameId,
      { opponent: "   " },
      buildSessionCookieValue(),
    );
    expect(response.status).toBe(400);

    const [row] = await db.select().from(game).where(eq(game.id, gameId));
    expect(row?.opponent).toBe("Original Opponent");
  });

  it("updates teamScore, opponentScore, startTime, and eventName for dual-meet and event tracking", async () => {
    const { gameId } = await seedGame({ sport: "track", gender: "boys" });

    const response = await patchGame(
      gameId,
      {
        eventName: "Middlesex League Championship",
        startTime: "10:00 AM",
        teamScore: 78,
        opponentScore: 62,
      },
      buildSessionCookieValue(),
    );
    expect(response.status).toBe(200);

    const [row] = await db.select().from(game).where(eq(game.id, gameId));
    expect(row?.eventName).toBe("Middlesex League Championship");
    expect(row?.startTime).toBe("10:00"); // stored as 24-hour HH:MM
    expect(row?.teamScore).toBe(78);
    expect(row?.opponentScore).toBe(62);
  });

  it("allows setting scores back to null", async () => {
    const { gameId } = await seedGame({ sport: "track", gender: "girls" });

    await patchGame(
      gameId,
      { teamScore: 50, opponentScore: 40 },
      buildSessionCookieValue(),
    );

    const clearResponse = await patchGame(
      gameId,
      { teamScore: null, opponentScore: null },
      buildSessionCookieValue(),
    );
    expect(clearResponse.status).toBe(200);

    const [row] = await db.select().from(game).where(eq(game.id, gameId));
    expect(row?.teamScore).toBeNull();
    expect(row?.opponentScore).toBeNull();
  });

  it("404s for a nonexistent game", async () => {
    const response = await patchGame(
      "00000000-0000-0000-0000-000000000000",
      { opponent: "Weston" },
      buildSessionCookieValue(),
    );
    expect(response.status).toBe(404);
  });
});
