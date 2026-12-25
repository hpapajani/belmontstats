import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { athlete, athleteNickname } from "@/schema";
import { buildSessionCookieValue } from "@/lib/auth/admin-session";
import { PATCH as patchAthlete } from "@/app/api/admin/athletes/[athleteId]/route";
import { POST as postMerge } from "@/app/api/admin/athletes/merge/route";
import { POST as postUndo } from "@/app/api/admin/athletes/merge/[mergeId]/undo/route";
import { findLikelyDuplicates, namesAreClose } from "@/lib/db/athlete-admin";
import { resetDb } from "../helpers/db";
import { seedAthlete, seedGame } from "../helpers/seed";

vi.setConfig({ testTimeout: 120_000, hookTimeout: 120_000 }); // each query crosses the network

/** Builds a request, with the admin cookie unless `cookie` is false. */
function req(url: string, method: string, body: unknown, cookie = true): NextRequest {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (cookie) headers.cookie = `admin_session=${buildSessionCookieValue()}`;
  return new NextRequest(`http://localhost${url}`, { method, headers, body: JSON.stringify(body) });
}

describe("athlete admin API", () => {
  beforeEach(resetDb);

  it("every route refuses a request with no admin cookie (401)", async () => {
    const id = "11111111-1111-4111-8111-111111111111";
    expect((await patchAthlete(req(`/api/admin/athletes/${id}`, "PATCH", {}, false), { params: Promise.resolve({ athleteId: id }) })).status).toBe(401);
    expect((await postMerge(req("/api/admin/athletes/merge", "POST", {}, false))).status).toBe(401);
    expect((await postUndo(req(`/x`, "POST", {}, false), { params: Promise.resolve({ mergeId: id }) })).status).toBe(401);
  });

  it("PATCH saves name, class year, hidden flag and nicknames", async () => {
    const { teamId } = await seedGame({ sport: "soccer", gender: "girls" });
    const id = await seedAthlete(teamId, { firstName: "Maya", lastName: "Chen" });
    const year = new Date().getUTCFullYear() + 1;
    const response = await patchAthlete(
      req(`/api/admin/athletes/${id}`, "PATCH", { firstName: " Maia ", classYear: year, isHidden: true, nicknames: ["The Wall", "  ", "MC"] }),
      { params: Promise.resolve({ athleteId: id }) },
    );
    expect(response.status).toBe(200);
    const [row] = await db.select().from(athlete).where(eq(athlete.id, id));
    expect(row).toMatchObject({ firstName: "Maia", lastName: "Chen", classYear: year, isHidden: true });
    const nicks = await db.select().from(athleteNickname).where(eq(athleteNickname.athleteId, id));
    expect(nicks.sort((a, b) => a.position - b.position).map((n) => n.nickname)).toEqual(["The Wall", "MC"]); // blank dropped
  });

  it("PATCH rejects a wrong type (400), an empty name (400) and an unknown athlete (404)", async () => {
    const { teamId } = await seedGame({ sport: "soccer", gender: "girls" });
    const id = await seedAthlete(teamId);
    const call = (athleteId: string, body: unknown) => patchAthlete(req(`/api/admin/athletes/${athleteId}`, "PATCH", body), { params: Promise.resolve({ athleteId }) });
    expect((await call(id, { classYear: "2027" })).status).toBe(400);
    expect((await call(id, { firstName: "  " })).status).toBe(400);
    expect((await call("22222222-2222-4222-8222-222222222222", { firstName: "X" })).status).toBe(404);
  });

  it("merge route: bad body is 400, same athlete twice is 400, a real merge works and can be undone over the API", async () => {
    const { teamId } = await seedGame({ sport: "soccer", gender: "girls" });
    const a = await seedAthlete(teamId, { firstName: "Maya", lastName: "Chen" });
    const b = await seedAthlete(teamId, { firstName: "Maia", lastName: "Chen" });
    expect((await postMerge(req("/api/admin/athletes/merge", "POST", { survivorId: "nope" }))).status).toBe(400);
    expect((await postMerge(req("/api/admin/athletes/merge", "POST", { survivorId: a, loserId: a, resolutions: [] }))).status).toBe(400);

    const merged = await postMerge(req("/api/admin/athletes/merge", "POST", { survivorId: a, loserId: b, resolutions: [] }));
    expect(merged.status).toBe(200);
    const { mergeId } = await merged.json();
    expect(await db.select().from(athlete).where(eq(athlete.id, b))).toHaveLength(0);

    expect((await postUndo(req("/x", "POST", {}), { params: Promise.resolve({ mergeId }) })).status).toBe(200);
    expect(await db.select().from(athlete).where(eq(athlete.id, b))).toHaveLength(1);
    // A second undo is refused with 409.
    expect((await postUndo(req("/x", "POST", {}), { params: Promise.resolve({ mergeId }) })).status).toBe(409);
  });
});

describe("duplicate finder", () => {
  beforeEach(resetDb);

  it("namesAreClose: tiny typos match, different people do not, short names are stricter", () => {
    expect(namesAreClose("Maya Chen", "Maya Chenn")).toBe(1);
    expect(namesAreClose("Maya Chen", "maya  chen")).toBe(0);
    expect(namesAreClose("Maya Chen", "Sofia Rossi")).toBeNull();
    expect(namesAreClose("Jo Li", "Al Li")).toBeNull(); // 2 letters apart but only 5 characters long
  });

  it("finds a near-identical name with the same class year, but not a different class year", async () => {
    const { teamId } = await seedGame({ sport: "soccer", gender: "girls" });
    const maya = await seedAthlete(teamId, { firstName: "Maya", lastName: "Chen" });
    const typo = await seedAthlete(teamId, { firstName: "Maya", lastName: "Chenn" });
    const otherYear = await seedAthlete(teamId, { firstName: "Maya", lastName: "Chen" });
    const year = new Date().getUTCFullYear() + 1;
    await db.update(athlete).set({ classYear: year }).where(eq(athlete.id, maya));
    await db.update(athlete).set({ classYear: year }).where(eq(athlete.id, typo));
    await db.update(athlete).set({ classYear: year + 1 }).where(eq(athlete.id, otherYear));
    const found = await findLikelyDuplicates(maya);
    expect(found.map((f) => f.athleteId)).toEqual([typo]);
  });
});
