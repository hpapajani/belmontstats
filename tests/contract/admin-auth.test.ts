import { beforeEach, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { db } from "@/lib/db/client";
import { rateLimitBucket } from "@/schema";
import {
  buildSessionCookieValue,
  createAdminSession,
} from "@/lib/auth/admin-session";
import { adminLoginRule, assertNotRateLimited } from "@/lib/auth/rate-limit";
import { InvalidAdminSecretError, RateLimitedError } from "@/lib/errors";
import { resetDb } from "../helpers/db";
import { seedGame } from "../helpers/seed";
import { POST as revokePin } from "@/app/api/admin/games/[gameId]/revoke-pin/route";

/**
 * T060 — contracts/admin-auth.md.
 *
 * `POST /admin/login` is a Server Action (`app/admin/login/actions.ts`),
 * which — like every `next/headers` consumer — only works inside Next's
 * own request-scoped rendering (the same limitation `lib/http/client-ip.ts`
 * documents for `getClientIp()`); calling it directly here would throw
 * before ever reaching the logic this contract cares about. So these
 * tests exercise `createAdminSession` (the piece that implements the
 * documented 401 behavior, and which throws before touching `cookies()`
 * on a wrong secret) and `assertNotRateLimited` with `adminLoginRule`
 * directly instead. The actual form-submit -> cookie -> redirect flow was
 * verified against a real browser in Human Review Gate 1.
 */
describe("POST /admin/login", () => {
  beforeEach(async () => {
    await db.delete(rateLimitBucket);
  });

  it("rejects a wrong password with InvalidAdminSecretError", async () => {
    await expect(createAdminSession("definitely-wrong")).rejects.toThrow(
      InvalidAdminSecretError,
    );
  });

  it("rate-limits admin-login attempts the same way as PIN attempts", async () => {
    for (let i = 0; i < adminLoginRule.limit; i++) {
      await assertNotRateLimited("admin-login", "9.9.9.9", adminLoginRule);
    }
    await expect(
      assertNotRateLimited("admin-login", "9.9.9.9", adminLoginRule),
    ).rejects.toThrow(RateLimitedError);
  });
});

/** T060 — a route handler receives a real `NextRequest`, so this one is testable directly. */
function postRevoke(gameId: string, cookieValue?: string): Promise<Response> {
  const headers: HeadersInit = {};
  if (cookieValue !== undefined) {
    headers["cookie"] = `admin_session=${cookieValue}`;
  }
  const request = new NextRequest(
    `http://localhost/api/admin/games/${gameId}/revoke-pin`,
    { method: "POST", headers },
  );
  return revokePin(request, { params: Promise.resolve({ gameId }) });
}

describe("POST /api/admin/games/[gameId]/revoke-pin", () => {
  beforeEach(async () => {
    await resetDb();
  });

  it("rejects a request with no session cookie", async () => {
    const { gameId } = await seedGame({ sport: "soccer", gender: "boys" });
    const response = await postRevoke(gameId);
    expect(response.status).toBe(401);
  });

  it("rejects a request with a tampered session cookie", async () => {
    const { gameId } = await seedGame({ sport: "soccer", gender: "boys" });
    const response = await postRevoke(gameId, "not-a-real-session");
    expect(response.status).toBe(401);
  });

  it("returns 404 for a nonexistent game", async () => {
    const response = await postRevoke(
      "00000000-0000-0000-0000-000000000000",
      buildSessionCookieValue(),
    );
    expect(response.status).toBe(404);
  });

  it("revokes the old pin and returns a working new one", async () => {
    const { gameId, pin } = await seedGame({
      sport: "soccer",
      gender: "boys",
    });
    const response = await postRevoke(gameId, buildSessionCookieValue());
    const body = await response.json();
    expect(response.status).toBe(200);
    expect(body.gameId).toBe(gameId);
    expect(body.newPin).toMatch(/^\d{6}$/);
    expect(body.newPin).not.toBe(pin);
  });
});
