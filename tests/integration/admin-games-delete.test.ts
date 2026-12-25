import { beforeEach, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { contributionRecord, game } from "@/schema";
import { buildSessionCookieValue } from "@/lib/auth/admin-session";
import { DELETE as deleteRoute } from "@/app/api/admin/games/[gameId]/route";
import { getAdminGamesList } from "@/lib/db/admin-games";
import { getBoxScoreMeta } from "@/lib/db/box-score-read";
import { getEntryPageData } from "@/lib/db/entry-page-data";
import { assertValidPin } from "@/lib/auth/pin";
import { InvalidPinError } from "@/lib/errors";
import { resetDb } from "../helpers/db";
import { seedGame } from "../helpers/seed";

function deleteGameRequest(
  gameId: string,
  cookieValue?: string,
): Promise<Response> {
  const headers: HeadersInit = {};
  if (cookieValue !== undefined) {
    headers["cookie"] = `admin_session=${cookieValue}`;
  }
  const request = new NextRequest(`http://localhost/api/admin/games/${gameId}`, {
    method: "DELETE",
    headers,
  });
  return deleteRoute(request, { params: Promise.resolve({ gameId }) });
}

describe("DELETE /api/admin/games/[gameId]", () => {
  beforeEach(async () => {
    await resetDb();
  });

  it("rejects a request with no session cookie", async () => {
    const { gameId } = await seedGame({ sport: "soccer", gender: "boys" });
    const response = await deleteGameRequest(gameId);
    expect(response.status).toBe(401);
  });

  it("soft-deletes: sets deletedAt and audits a remove ContributionRecord (ARCH-002)", async () => {
    const { gameId } = await seedGame({ sport: "soccer", gender: "boys" });

    const response = await deleteGameRequest(gameId, buildSessionCookieValue());
    expect(response.status).toBe(200);

    const [after] = await db.select().from(game).where(eq(game.id, gameId));
    expect(after?.deletedAt).not.toBeNull();

    const records = await db
      .select()
      .from(contributionRecord)
      .where(eq(contributionRecord.gameId, gameId));
    expect(records.some((r) => r.action === "remove")).toBe(true);
  });

  it("is not a real delete — the row and its stats/audit trail survive", async () => {
    const { gameId } = await seedGame({ sport: "soccer", gender: "boys" });
    await deleteGameRequest(gameId, buildSessionCookieValue());

    const [row] = await db.select().from(game).where(eq(game.id, gameId));
    expect(row).toBeDefined();
  });

  it("disappears from the admin games list", async () => {
    const { gameId } = await seedGame({ sport: "soccer", gender: "boys" });
    await deleteGameRequest(gameId, buildSessionCookieValue());

    const list = await getAdminGamesList();
    expect(list.some((g) => g.gameId === gameId)).toBe(false);
  });

  it("disappears from the public box score and entry pages", async () => {
    const { gameId } = await seedGame({ sport: "soccer", gender: "boys" });
    await deleteGameRequest(gameId, buildSessionCookieValue());

    expect(await getBoxScoreMeta(gameId)).toBeNull();
    expect(await getEntryPageData(gameId)).toBeNull();
  });

  it("404s for a nonexistent game", async () => {
    const response = await deleteGameRequest(
      "00000000-0000-0000-0000-000000000000",
      buildSessionCookieValue(),
    );
    expect(response.status).toBe(404);
  });

  it("blocks stat-crew PIN entry for a deleted game (write-path defense-in-depth)", async () => {
    const { gameId, pin } = await seedGame({ sport: "soccer", gender: "boys" });
    await deleteGameRequest(gameId, buildSessionCookieValue());

    await expect(assertValidPin(gameId, pin)).rejects.toThrow(InvalidPinError);
  });

  it("404s deleting an already-deleted game", async () => {
    const { gameId } = await seedGame({ sport: "soccer", gender: "boys" });
    const cookie = buildSessionCookieValue();
    await deleteGameRequest(gameId, cookie);

    const second = await deleteGameRequest(gameId, cookie);
    expect(second.status).toBe(404);
  });
});
