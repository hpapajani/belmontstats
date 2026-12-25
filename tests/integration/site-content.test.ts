import { beforeEach, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { heroSlide, season, sitePage, team } from "@/schema";
import { addSlide, getActiveSlides, getSlidesForAdmin, moveSlide, MAX_SLIDES, purgeSlide, removeSlide, replaceSlideImages, restoreSlide, setSlideAlt } from "@/lib/db/hero-slides";
import { DEFAULT_ABOUT, getAboutPage, saveAboutPage } from "@/lib/db/site-content";
import { applyHeroToAllSeasons, getResolvedTeamHero, getTeamHeroEditorData, setTeamHero } from "@/lib/db/team-hero";
import { resetDb } from "../helpers/db";

vi.setConfig({ testTimeout: 120_000, hookTimeout: 120_000 }); // each query crosses the network

/** Static file paths (not Vercel Blob URLs), so the cleanup code never needs a storage token. */
const img = (name: string) => ({ desktopUrl: `/t/${name}-d.webp`, mobileUrl: `/t/${name}-m.webp`, altText: "" });
const order = async () => (await getActiveSlides()).map((s) => s.desktopUrl.replace(/^\/t\/|-d\.webp$/g, ""));

describe("homepage carousel slides", () => {
  beforeEach(resetDb);

  it("adds slides at the end, in order", async () => {
    await addSlide(img("a"));
    await addSlide(img("b"));
    await addSlide(img("c"));
    expect(await order()).toEqual(["a", "b", "c"]);
  });

  it("moves a slide up and down, and does nothing at the ends", async () => {
    const [a, b, c] = [await addSlide(img("a")), await addSlide(img("b")), await addSlide(img("c"))];
    await moveSlide(c.id, "up");
    expect(await order()).toEqual(["a", "c", "b"]);
    await moveSlide(a.id, "up"); // already first
    await moveSlide(b.id, "down"); // already last
    expect(await order()).toEqual(["a", "c", "b"]);
    await moveSlide(a.id, "down");
    expect(await order()).toEqual(["c", "a", "b"]);
  });

  it("remove hides the slide, Undo (restore) brings it back in its old place, purge erases it for good", async () => {
    const [a, b, c] = [await addSlide(img("a")), await addSlide(img("b")), await addSlide(img("c"))];
    await removeSlide(b.id);
    expect(await order()).toEqual(["a", "c"]);
    await restoreSlide(b.id);
    expect(await order()).toEqual(["a", "b", "c"]);

    await removeSlide(a.id);
    await purgeSlide(a.id);
    expect(await db.select().from(heroSlide).where(eq(heroSlide.id, a.id))).toHaveLength(0);
    expect(await order()).toEqual(["b", "c"]);
    // purge only erases an already-hidden slide: a visible one is safe.
    await purgeSlide(c.id);
    expect(await order()).toEqual(["b", "c"]);
    await expect(removeSlide(a.id)).rejects.toThrow(); // gone
  });

  it("Undo puts a removed slide back in its exact old place, even after other slides moved or were added", async () => {
    const [a, b, c] = [await addSlide(img("a")), await addSlide(img("b")), await addSlide(img("c"))];
    await moveSlide(b.id, "up"); // b, a, c
    await removeSlide(b.id); // a, c
    await addSlide(img("d")); // a, c, d
    await restoreSlide(b.id);
    expect(await order()).toEqual(["b", "a", "c", "d"]);
    await removeSlide(c.id);
    await moveSlide(a.id, "down"); // moving while c is hidden
    await restoreSlide(c.id);
    expect((await order()).sort()).toEqual(["a", "b", "c", "d"]);
  });

  it("the admin list erases slides removed more than 2 minutes ago, and keeps recent ones for Undo", async () => {
    const [a, b] = [await addSlide(img("a")), await addSlide(img("b"))];
    await removeSlide(a.id);
    await removeSlide(b.id);
    await db.update(heroSlide).set({ updatedAt: new Date(Date.now() - 5 * 60 * 1000) }).where(eq(heroSlide.id, a.id));
    await getSlidesForAdmin();
    const left = await db.select().from(heroSlide);
    expect(left.map((r) => r.id)).toEqual([b.id]); // a was stale, b is still inside its Undo window
  });

  it("replaces photos in place, edits the description, and validates its length", async () => {
    const a = await addSlide(img("a"));
    await replaceSlideImages(a.id, { desktopUrl: "/t/new-d.webp", mobileUrl: "/t/new-m.webp" });
    await setSlideAlt(a.id, "  Team huddle  ");
    const [row] = await getActiveSlides();
    expect(row).toMatchObject({ desktopUrl: "/t/new-d.webp", altText: "Team huddle", position: 0 });
    await expect(setSlideAlt(a.id, "x".repeat(201))).rejects.toThrow(/too long/);
  });

  it(`refuses a ${MAX_SLIDES + 1}th slide`, async () => {
    for (let i = 0; i < MAX_SLIDES; i++) await addSlide(img(`s${i}`));
    await expect(addSlide(img("extra"))).rejects.toThrow(/full/);
  });
});

describe("About page content", () => {
  beforeEach(resetDb);

  it("falls back to the built-in text when no row exists", async () => {
    expect(await getAboutPage()).toEqual(DEFAULT_ABOUT);
  });

  it("saves (insert, then update) and trims the small fields", async () => {
    await saveAboutPage({ title: "  About us ", subtitle: " Hi ", versionLabel: " v2 ", body: "| a |\n|---|" });
    expect(await getAboutPage()).toEqual({ title: "About us", subtitle: "Hi", versionLabel: "v2", body: "| a |\n|---|" });
    await saveAboutPage({ title: "Again", subtitle: "", versionLabel: "", body: "text" });
    expect((await getAboutPage()).title).toBe("Again");
    expect(await db.select().from(sitePage)).toHaveLength(1);
  });

  it("rejects an empty title and text that is too long", async () => {
    await expect(saveAboutPage({ ...DEFAULT_ABOUT, title: "  " })).rejects.toThrow(/title/);
    await expect(saveAboutPage({ ...DEFAULT_ABOUT, body: "x".repeat(20001) })).rejects.toThrow(/too long/);
  });
});

describe("team hero (one per season, others inherit)", () => {
  beforeEach(resetDb);

  /** Three seasons of girls soccer: 2024, 2025, 2026 (oldest first). Returns their team ids. */
  async function threeSeasons() {
    const ids: string[] = [];
    for (const year of [2024, 2025, 2026]) {
      const [s] = await db.insert(season).values({ label: `${year}`, startDate: `${year}-09-01`, endDate: `${year}-11-30`, seasonType: "fall" }).returning();
      const [t] = await db.insert(team).values({ sport: "soccer", gender: "girls", seasonId: s!.id }).returning();
      ids.push(t!.id);
    }
    return ids as [string, string, string];
  }

  it("a season with no hero borrows the nearest later season's, and the editor says which", async () => {
    const [t24, t25, t26] = await threeSeasons();
    await setTeamHero(t26, { desktopUrl: "/t/h26-d.webp", mobileUrl: "/t/h26-m.webp" });
    const editor = await getTeamHeroEditorData(t25);
    expect(editor).toMatchObject({ hasOwn: false, seasonLabel: "2025", otherSeasonsWithHero: 1 });
    expect(editor!.resolved).toMatchObject({ desktop: "/t/h26-d.webp", mobile: "/t/h26-m.webp", source: "future", sourceSeasonLabel: "2026" });
    const own = await getTeamHeroEditorData(t26);
    expect(own).toMatchObject({ hasOwn: true });
    expect(own!.resolved.source).toBe("own");
    expect(t24).toBeTruthy();
  });

  it("falls back to the built-in default when no season has a hero, and removing a hero goes back to that", async () => {
    const [, t25] = await threeSeasons();
    const [row] = await db.select().from(team).where(eq(team.id, t25));
    expect((await getResolvedTeamHero("soccer", "girls", row!.seasonId)).source).toBe("default");
    await setTeamHero(t25, { desktopUrl: "/t/a-d.webp", mobileUrl: "/t/a-m.webp" });
    expect((await getResolvedTeamHero("soccer", "girls", row!.seasonId)).source).toBe("own");
    await setTeamHero(t25, null);
    expect((await getResolvedTeamHero("soccer", "girls", row!.seasonId)).source).toBe("default");
  });

  it("'use for all seasons' copies this hero onto every other season, replacing theirs", async () => {
    const [t24, t25, t26] = await threeSeasons();
    await setTeamHero(t24, { desktopUrl: "/t/old-d.webp", mobileUrl: "/t/old-m.webp" });
    await setTeamHero(t26, { desktopUrl: "/t/new-d.webp", mobileUrl: "/t/new-m.webp" });
    expect(await applyHeroToAllSeasons(t26)).toEqual({ changed: 2 });
    for (const id of [t24, t25, t26]) {
      const [row] = await db.select().from(team).where(eq(team.id, id));
      expect(row).toMatchObject({ heroDesktopUrl: "/t/new-d.webp", heroMobileUrl: "/t/new-m.webp" });
    }
    // A season with no hero of its own has nothing to copy.
    await setTeamHero(t26, null);
    await expect(applyHeroToAllSeasons(t26)).rejects.toThrow();
  });

  it("an unknown team is a not-found error", async () => {
    await expect(setTeamHero("33333333-3333-4333-8333-333333333333", null)).rejects.toThrow();
    expect(await getTeamHeroEditorData("33333333-3333-4333-8333-333333333333")).toBeNull();
  });
});
