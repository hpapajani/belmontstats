import { beforeEach, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { contributionRecord, game } from "@/schema";
import { buildSessionCookieValue } from "@/lib/auth/admin-session";
import { POST as revokeRoute } from "@/app/api/admin/games/[gameId]/revoke/route";
import { resetDb } from "../helpers/db";
import { seedGame } from "../helpers/seed";

function revoke(gameId: string, cookieValue?: string): Promise<Response> {
  const headers: HeadersInit = {};
  if (cookieValue !== undefined) {
    headers["cookie"] = `admin_session=${cookieValue}`;
  }
  const request = new NextRequest(
    `http://localhost/api/admin/games/${gameId}/revoke`,
    { method: "POST", headers },
  );
  return revokeRoute(request, { params: Promise.resolve({ gameId }) });
}

describe("POST /api/admin/games/[gameId]/revoke", () => {
  beforeEach(async () => {
    await resetDb();
  });

  it("rejects a request with no session cookie", async () => {
    const { gameId } = await seedGame({ sport: "soccer", gender: "boys" });
    const response = await revoke(gameId);
    expect(response.status).toBe(401);
  });

  it("sets pinRevoked without replacing pinHash, and audits pin_revoke (FR-006/FR-018)", async () => {
    const { gameId } = await seedGame({ sport: "soccer", gender: "boys" });
    const [before] = await db.select().from(game).where(eq(game.id, gameId));

    const response = await revoke(gameId, buildSessionCookieValue());
    expect(response.status).toBe(200);

    const [after] = await db.select().from(game).where(eq(game.id, gameId));
    expect(after?.pinRevoked).toBe(true);
    expect(after?.pinHash).toBe(before?.pinHash); // no reissue — this is the point of the test

    const records = await db
      .select()
      .from(contributionRecord)
      .where(eq(contributionRecord.gameId, gameId));
    expect(records.some((r) => r.action === "pin_revoke")).toBe(true);
  });

  it("404s for a nonexistent game", async () => {
    const response = await revoke(
      "00000000-0000-0000-0000-000000000000",
      buildSessionCookieValue(),
    );
    expect(response.status).toBe(404);
  });
});
