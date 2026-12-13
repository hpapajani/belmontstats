import { test, expect } from "@playwright/test";
import { resetDb } from "../helpers/db";
import { seedAthlete, seedGame } from "../helpers/seed";

/** 003-v3-roadmap/design-overhaul User Story 3: career profile page. */
test.describe("Athlete career profile", () => {
  test.beforeEach(async () => {
    await resetDb();
  });

  test("a single-season athlete's career page reads as complete, not a stub", async ({
    page,
  }) => {
    const { teamId } = await seedGame({ sport: "soccer", gender: "girls" });
    const athleteId = await seedAthlete(teamId, {
      firstName: "Mia",
      lastName: "Costa",
    });

    await page.goto(`/athlete/${athleteId}/career`);
    await expect(page.getByRole("heading", { name: "Mia Costa" })).toBeVisible();
    await expect(page.getByText("Career Profile")).toBeVisible();
    await expect(page.getByText(/coming soon/i)).toHaveCount(0);
  });
});
