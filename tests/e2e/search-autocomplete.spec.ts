import { test, expect } from "@playwright/test";
import { resetDb } from "../helpers/db";
import { seedAthlete, seedGame } from "../helpers/seed";

/** 003-v3-roadmap/search-architecture User Story 1: instant suggestions, click-through navigation. */
test.describe("Search — instant suggestions", () => {
  test.beforeEach(async () => {
    await resetDb();
  });

  test("typing a partial name shows a suggestion; clicking it navigates to the athlete page", async ({
    page,
  }) => {
    const { teamId } = await seedGame({ sport: "soccer", gender: "girls" });
    const athleteId = await seedAthlete(teamId, {
      firstName: "Priya",
      lastName: "Sharma",
    });

    // the header search box (every page except /search) shows the quick lookup list
    await page.goto("/");
    // next dev compiles this route + /api/search/autocomplete on first hit;
    // interacting before that settles can race a Fast Refresh remount that
    // detaches the just-rendered suggestion link mid-click (verified by
    // reproducing directly — waiting for the route to go idle first
    // eliminates it, in dev only, never a production behavior).
    await page.waitForLoadState("networkidle");
    await page.getByRole("combobox").fill("priya");

    const suggestion = page.getByRole("link", { name: "Priya Sharma" });
    await expect(suggestion).toBeVisible();
    await suggestion.click();

    await expect(page).toHaveURL(`/athlete/${athleteId}`);
  });

  test("homepage presents exactly one search input", async ({ page }) => {
    await page.goto("/");
    const inputs = page.getByRole("combobox");
    await expect(inputs).toHaveCount(1);
  });
});
