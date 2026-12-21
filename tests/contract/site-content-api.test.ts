import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { heroSlide, season, team } from "@/schema";
import { buildSessionCookieValue } from "@/lib/auth/admin-session";
import { POST as postHero, DELETE as deleteHero } from "@/app/api/admin/teams/[teamId]/hero/route";
import { POST as postApplyAll } from "@/app/api/admin/teams/[teamId]/hero/apply-all/route";
import { POST as postSlide } from "@/app/api/admin/hero-slides/route";
import { PATCH as patchSlide, DELETE as deleteSlide, PUT as putSlide } from "@/app/api/admin/hero-slides/[slideId]/route";
import { PATCH as patchAbout } from "@/app/api/admin/site-pages/about/route";
import { addSlide, getActiveSlides } from "@/lib/db/hero-slides";
import { getAboutPage } from "@/lib/db/site-content";
import { resetDb } from "../helpers/db";

vi.setConfig({ testTimeout: 120_000, hookTimeout: 120_000 }); // each query crosses the network

const ID = "11111111-1111-4111-8111-111111111111";
const json = (url: string, method: string, body: unknown, cookie = true) =>
  new NextRequest(`http://localhost${url}`, {
    method,
    headers: { "Content-Type": "application/json", ...(cookie ? { cookie: `admin_session=${buildSessionCookieValue()}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
const form = (url: string, method: string, data: FormData, cookie = true) =>
  new NextRequest(`http://localhost${url}`, { method, headers: cookie ? { cookie: `admin_session=${buildSessionCookieValue()}` } : {}, body: data });

describe("site content API", () => {
  beforeEach(resetDb);

  it("every route refuses a request with no admin cookie (401)", async () => {
    const teamP = { params: Promise.resolve({ teamId: ID }) };
    const slideP = { params: Promise.resolve({ slideId: ID }) };
    const empty = () => form("/x", "POST", new FormData(), false);
    expect((await postHero(empty(), teamP)).status).toBe(401);
    expect((await deleteHero(json("/x", "DELETE", undefined, false), teamP)).status).toBe(401);
    expect((await postApplyAll(json("/x", "POST", {}, false), teamP)).status).toBe(401);
    expect((await postSlide(empty())).status).toBe(401);
    expect((await patchSlide(json("/x", "PATCH", {}, false), slideP)).status).toBe(401);
    expect((await putSlide(form("/x", "PUT", new FormData(), false), slideP)).status).toBe(401);
    expect((await deleteSlide(json("/x", "DELETE", undefined, false), slideP)).status).toBe(401);
    expect((await patchAbout(json("/x", "PATCH", {}, false))).status).toBe(401);
  });

  it("rejects a bad id (400) and an upload that is not a WebP (400)", async () => {
    expect((await postHero(form("/x", "POST", new FormData()), { params: Promise.resolve({ teamId: "nope" }) })).status).toBe(400);
    expect((await patchSlide(json("/x", "PATCH", { action: "up" }), { params: Promise.resolve({ slideId: "nope" }) })).status).toBe(400);

    const data = new FormData();
    data.set("desktop", new File([new Uint8Array(20)], "a.png", { type: "image/png" }));
    data.set("mobile", new File([new Uint8Array(20)], "b.png", { type: "image/png" }));
    const response = await postHero(form("/x", "POST", data), { params: Promise.resolve({ teamId: ID }) });
    expect(response.status).toBe(400);
    expect((await response.json()).message).toMatch(/WebP/);
    expect((await postSlide(form("/x", "POST", new FormData()))).status).toBe(400); // no photo chosen
  });

  it("slide PATCH: move, edit description, restore; bad action is 400; unknown slide is 404", async () => {
    const a = await addSlide({ desktopUrl: "/t/a-d.webp", mobileUrl: "/t/a-m.webp", altText: "" });
    const b = await addSlide({ desktopUrl: "/t/b-d.webp", mobileUrl: "/t/b-m.webp", altText: "" });
    const call = (slideId: string, body: unknown) => patchSlide(json(`/x`, "PATCH", body), { params: Promise.resolve({ slideId }) });
    expect((await call(b.id, { action: "up" })).status).toBe(200);
    expect((await getActiveSlides()).map((s) => s.id)).toEqual([b.id, a.id]);
    expect((await call(a.id, { action: "alt", alt: "Huddle" })).status).toBe(200);
    expect((await getActiveSlides())[1]!.altText).toBe("Huddle");
    expect((await call(a.id, { action: "alt" })).status).toBe(400); // alt text missing
    expect((await call(a.id, { action: "sideways" })).status).toBe(400);
    expect((await call("22222222-2222-4222-8222-222222222222", { action: "up" })).status).toBe(404);
  });

  it("slide DELETE hides it, a second DELETE with ?purge=1 erases it", async () => {
    const a = await addSlide({ desktopUrl: "/t/a-d.webp", mobileUrl: "/t/a-m.webp", altText: "" });
    const p = { params: Promise.resolve({ slideId: a.id }) };
    expect((await deleteSlide(json("/x", "DELETE", undefined), p)).status).toBe(200);
    expect(await getActiveSlides()).toHaveLength(0);
    expect(await db.select().from(heroSlide).where(eq(heroSlide.id, a.id))).toHaveLength(1); // still there for Undo
    expect((await deleteSlide(new NextRequest("http://localhost/x?purge=1", { method: "DELETE", headers: { cookie: `admin_session=${buildSessionCookieValue()}` } }), p)).status).toBe(200);
    expect(await db.select().from(heroSlide).where(eq(heroSlide.id, a.id))).toHaveLength(0);
  });

  it("team hero DELETE: 404 for an unknown team; works for a real one", async () => {
    expect((await deleteHero(json("/x", "DELETE", undefined), { params: Promise.resolve({ teamId: ID }) })).status).toBe(404);
    const [s] = await db.insert(season).values({ label: "2026", startDate: "2026-09-01", endDate: "2026-11-30", seasonType: "fall" }).returning();
    const [t] = await db.insert(team).values({ sport: "soccer", gender: "boys", seasonId: s!.id, heroDesktopUrl: "/t/d.webp", heroMobileUrl: "/t/m.webp" }).returning();
    expect((await deleteHero(json("/x", "DELETE", undefined), { params: Promise.resolve({ teamId: t!.id }) })).status).toBe(200);
    const [row] = await db.select().from(team).where(eq(team.id, t!.id));
    expect(row!.heroDesktopUrl).toBeNull();
    // "use for all seasons" with no hero of its own is a 404
    expect((await postApplyAll(json("/x", "POST", {}), { params: Promise.resolve({ teamId: t!.id }) })).status).toBe(404);
  });

  it("About PATCH: saves, rejects wrong types (400) and an empty title (400)", async () => {
    const ok = await patchAbout(json("/x", "PATCH", { title: "About", subtitle: "s", versionLabel: "v1", body: "| a | b |\n|---|---|" }));
    expect(ok.status).toBe(200);
    expect((await getAboutPage()).body).toBe("| a | b |\n|---|---|");
    expect((await patchAbout(json("/x", "PATCH", { title: 5, subtitle: "", versionLabel: "", body: "" }))).status).toBe(400);
    expect((await patchAbout(json("/x", "PATCH", { title: " ", subtitle: "", versionLabel: "", body: "" }))).status).toBe(400);
  });
});
