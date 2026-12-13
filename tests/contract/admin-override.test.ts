import { beforeEach, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { and, eq } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { contributionRecord, gameStatInvasion } from "@/schema";
import { buildSessionCookieValue } from "@/lib/auth/admin-session";
import { POST as postEntryRoute } from "@/app/api/entry/[gameId]/route";
import { POST as verifyPinRoute } from "@/app/api/entry/[gameId]/verify-pin/route";
import { GET as eventsGet } from "@/app/api/entry/[gameId]/events/route";
import { getEntryPageData } from "@/lib/db/entry-page-data";
import { resetDb } from "../helpers/db";
import { seedAthlete, seedGame } from "../helpers/seed";

/** Admin override (plan Q. 19): a signed-in admin needs no crew code. No cookie still needs one. */
function req(url: string, body: unknown, admin: boolean, method = "POST"): NextRequest {
  const headers: HeadersInit = admin ? { cookie: `admin_session=${buildSessionCookieValue()}` } : {};
  return new NextRequest(`http://localhost${url}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

describe("admin override on entry endpoints", () => {
  beforeEach(async () => {
    await resetDb();
  });

  it("the entry POST works with the admin cookie and NO code, recorded as 'Admin'", async () => {
    const { gameId, teamId } = await seedGame({ sport: "soccer", gender: "boys" });
    const athleteId = await seedAthlete(teamId);
    const res = await postEntryRoute(
      req(`/api/entry/${gameId}`, { contributorName: "Somebody Else", stats: [{ athleteId, statFields: { goals: 2 } }] }, true),
      { params: Promise.resolve({ gameId }) },
    );
    expect(res.status).toBe(200);
    const rows = await db.select().from(gameStatInvasion).where(eq(gameStatInvasion.gameId, gameId));
    expect(rows).toHaveLength(1);
    const [record] = await db.select().from(contributionRecord).where(eq(contributionRecord.gameId, gameId));
    expect(record?.contributorName).toBe("Admin");
  });

  it("without the admin cookie a code is still required", async () => {
    const { gameId, teamId } = await seedGame({ sport: "soccer", gender: "boys" });
    const athleteId = await seedAthlete(teamId);
    const res = await postEntryRoute(
      req(`/api/entry/${gameId}`, { contributorName: "X", stats: [{ athleteId, statFields: { goals: 2 } }] }, false),
      { params: Promise.resolve({ gameId }) },
    );
    expect(res.status).toBe(401); // no code and no cookie
  });

  it("works even when the game's code was turned off and when entry is switched off", async () => {
    const { gameId, teamId } = await seedGame({
      sport: "soccer",
      gender: "boys",
      pinRevoked: true,
      gameStatus: "final_score_only",
    });
    const athleteId = await seedAthlete(teamId);
    const res = await postEntryRoute(
      req(`/api/entry/${gameId}`, { contributorName: "A", stats: [{ athleteId, statFields: { goals: 1 } }] }, true),
      { params: Promise.resolve({ gameId }) },
    );
    expect(res.status).toBe(200);
  });

  it("the entry page data is hidden for a locked game unless the viewer is an admin", async () => {
    const { gameId } = await seedGame({ sport: "soccer", gender: "boys", gameStatus: "final_score_only" });
    expect(await getEntryPageData(gameId)).toBeNull();
    expect(await getEntryPageData(gameId, true)).not.toBeNull();
  });

  it("verify-pin accepts an admin with no code, but rejects a stranger", async () => {
    const { gameId } = await seedGame({ sport: "soccer", gender: "boys" });
    const ok = await verifyPinRoute(req(`/api/entry/${gameId}/verify-pin`, {}, true), { params: Promise.resolve({ gameId }) });
    expect(ok.status).toBe(200);
    const bad = await verifyPinRoute(req(`/api/entry/${gameId}/verify-pin`, { pin: "000000" }, false), { params: Promise.resolve({ gameId }) });
    expect(bad.status).toBe(403);
  });

  it("the live events list accepts the admin cookie and still refuses no cookie", async () => {
    const { gameId } = await seedGame({ sport: "soccer", gender: "boys" });
    const yes = await eventsGet(req(`/api/entry/${gameId}/events`, undefined, true, "GET"), { params: Promise.resolve({ gameId }) });
    expect(yes.status).toBe(200);
    const no = await eventsGet(req(`/api/entry/${gameId}/events`, undefined, false, "GET"), { params: Promise.resolve({ gameId }) });
    expect(no.status).toBe(401);
  });

  it("an admin's first entry counts as a human edit", async () => {
    const { gameId, teamId } = await seedGame({ sport: "soccer", gender: "boys" });
    const athleteId = await seedAthlete(teamId);
    await postEntryRoute(
      req(`/api/entry/${gameId}`, { contributorName: "A", stats: [{ athleteId, statFields: { goals: 1 } }] }, true),
      { params: Promise.resolve({ gameId }) },
    );
    const records = await db
      .select()
      .from(contributionRecord)
      .where(and(eq(contributionRecord.gameId, gameId), eq(contributionRecord.action, "submit")));
    expect(records).toHaveLength(1);
  });
});
