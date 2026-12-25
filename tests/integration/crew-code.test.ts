import { beforeEach, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { game } from "@/schema";
import { buildSessionCookieValue } from "@/lib/auth/admin-session";
import { verifyPin } from "@/lib/auth/hash";
import { GET as showRoute, POST as issueRoute } from "@/app/api/admin/games/[gameId]/code/route";
import { POST as replaceRoute } from "@/app/api/admin/games/[gameId]/revoke-pin/route";
import { POST as turnOffRoute } from "@/app/api/admin/games/[gameId]/revoke/route";
import { createGame } from "@/lib/db/admin-games";
import { resetDb } from "../helpers/db";
import { seedGame } from "../helpers/seed";

function call(handler: (r: NextRequest, c: { params: Promise<{ gameId: string }> }) => Promise<Response>, gameId: string, admin: boolean, method = "POST") {
  const headers: HeadersInit = admin ? { cookie: `admin_session=${buildSessionCookieValue()}` } : {};
  return handler(new NextRequest(`http://localhost/api/admin/games/${gameId}/x`, { method, headers }), {
    params: Promise.resolve({ gameId }),
  });
}

describe("crew code issue / show / replace / turn off", () => {
  beforeEach(async () => {
    await resetDb();
  });

  it("a seeded (synced-style) game has no issued code, and Show code returns null", async () => {
    const { gameId } = await seedGame({ sport: "soccer", gender: "boys" });
    const res = await call(showRoute, gameId, true, "GET");
    const body = await res.json();
    expect(body.pin).toBeNull();
    expect(body.issuedAt).toBeNull();
  });

  it("issues a first code, stores hash + encrypted copy + time, and Show code returns the same code", async () => {
    const { gameId } = await seedGame({ sport: "soccer", gender: "boys" });
    const issued = await (await call(issueRoute, gameId, true)).json();
    expect(issued.newPin).toMatch(/^\d{6}$/);
    const [row] = await db.select().from(game).where(eq(game.id, gameId));
    expect(row?.pinIssuedAt).not.toBeNull();
    expect(row?.pinEncrypted).toBeTruthy();
    expect(row?.pinEncrypted).not.toContain(issued.newPin); // not stored in plain text
    expect(verifyPin(issued.newPin, row!.pinHash)).toBe(true); // the hash still checks logins
    const shown = await (await call(showRoute, gameId, true, "GET")).json();
    expect(shown.pin).toBe(issued.newPin);
  });

  it("refuses to issue twice (so nothing is silently replaced) but Replace works and changes the code", async () => {
    const { gameId } = await seedGame({ sport: "soccer", gender: "boys" });
    const first = await (await call(issueRoute, gameId, true)).json();
    const again = await call(issueRoute, gameId, true);
    expect(again.status).toBe(409);
    const replaced = await (await call(replaceRoute, gameId, true)).json();
    expect(replaced.newPin).not.toBe(first.newPin);
    const shown = await (await call(showRoute, gameId, true, "GET")).json();
    expect(shown.pin).toBe(replaced.newPin);
  });

  it("Turn off hides the code; Replace turns access back on", async () => {
    const { gameId } = await seedGame({ sport: "soccer", gender: "boys" });
    await call(issueRoute, gameId, true);
    await call(turnOffRoute, gameId, true);
    const off = await (await call(showRoute, gameId, true, "GET")).json();
    expect(off.pin).toBeNull();
    expect(off.revoked).toBe(true);
    await call(replaceRoute, gameId, true);
    const on = await (await call(showRoute, gameId, true, "GET")).json();
    expect(on.revoked).toBe(false);
    expect(on.pin).toMatch(/^\d{6}$/);
  });

  it("Show code and Get crew code need an admin session", async () => {
    const { gameId } = await seedGame({ sport: "soccer", gender: "boys" });
    expect((await call(showRoute, gameId, false, "GET")).status).toBe(401);
    expect((await call(issueRoute, gameId, false)).status).toBe(401);
  });

  it("Add game issues a code at creation, viewable right away", async () => {
    const { teamId } = await seedGame({ sport: "soccer", gender: "boys" });
    const created = await createGame({ teamId, opponent: "Weston", date: "2026-10-01", homeAway: "home", ipAddress: "127.0.0.1" });
    const shown = await (await call(showRoute, created.gameId, true, "GET")).json();
    expect(shown.pin).toBe(created.pin);
  });
});
