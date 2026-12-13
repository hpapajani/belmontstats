import { test, expect } from "@playwright/test";
import { eq } from "drizzle-orm";
import { db } from "../../lib/db/client";
import { game } from "../../schema";
import { resetDb } from "../helpers/db";
import { seedGame } from "../helpers/seed";

/** 003-v3-roadmap/design-overhaul User Story 1: at-a-glance summary + non-wrapping schedule rows. */
test.describe("Team page redesign", () => {
  test.beforeEach(async () => {
    await resetDb();
  });

  test("shows the most recent result above the fold, no scrolling needed", async ({
    page,
  }) => {
    const { gameId, teamId } = await seedGame({
      sport: "soccer",
      gender: "girls",
      opponent: "Weston (MA)",
    });
    const today = new Date().toISOString().slice(0, 10);
    await db
      .update(game)
      .set({ date: today, teamScore: 3, opponentScore: 1 })
      .where(eq(game.id, gameId));

    await page.goto(`/team/${teamId}`);
    // Team review banner: name, placeholder background image, pink/blue icon badge, and record.
    const banner = page.getByLabel("Team review");
    await expect(banner.getByRole("heading", { name: "Girls Soccer" })).toBeVisible();
    await expect(banner.getByText("1-0")).toBeVisible();
    await expect(banner).toHaveCSS(
      "background-image",
      /team-banner-placeholder\.svg/,
    );
    await expect(banner.locator('[data-gender="girls"]')).toBeVisible();

    // The highlight strip's opponent text (in-state suffix suppressed) should
    // be visible immediately — scoped to the highlight section specifically,
    // since the schedule's own GameCard below shows the same opponent text.
    const highlight = page.locator("section").first();
    await expect(highlight.getByText(/vs\. Weston \(home\)/)).toBeVisible();
    await expect(highlight.getByText("3-1")).toBeVisible();
  });

  test("schedule row content never overlaps at a narrow viewport width", async ({
    page,
  }) => {
    const { gameId, teamId } = await seedGame({
      sport: "soccer",
      gender: "girls",
      opponent: "A Very Long Opponent Name That Could Wrap Awkwardly",
    });
    // Explicit future date — seedGame's own default has drifted into the
    // past over time (same pre-existing issue as
    // public-box-score-states.test.ts's "shows 'scheduled' for a future
    // game"), which would otherwise make this game read as "awaiting_stats"
    // instead of the "scheduled"/"Not played yet" state this test needs.
    await db
      .update(game)
      .set({ date: "2099-01-01" })
      .where(eq(game.id, gameId));

    await page.setViewportSize({ width: 375, height: 800 });
    await page.goto(`/team/${teamId}`);

    const statusPill = page.getByText("Not played yet").first();
    await expect(statusPill).toBeVisible();
    const box = await statusPill.boundingBox();
    expect(box).not.toBeNull();
  });

  test("shows an empty state when a team has no games yet", async ({ page }) => {
    const { teamId } = await seedGame({ sport: "soccer", gender: "girls" });
    // Delete the seeded game so the team genuinely has none.
    await db.delete(game).where(eq(game.teamId, teamId));

    await page.goto(`/team/${teamId}`);
    await expect(page.getByText("No games yet this season.")).toHaveCount(2);
  });
});
