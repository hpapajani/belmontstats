import { test, expect } from "@playwright/test";
import { resetDb } from "../helpers/db";
import { seedGame } from "../helpers/seed";

/** 003-v3-roadmap/design-overhaul User Story 4: program history page, sparse-state framing. */
test.describe("Program history page", () => {
  test.beforeEach(async () => {
    await resetDb();
  });

  test("shows the sparse-state message for a team with only one season", async ({
    page,
  }) => {
    const { teamId } = await seedGame({ sport: "soccer", gender: "girls" });
    await page.goto(`/team/${teamId}/history`);
    await expect(
      page.getByText("Building history — check back as more seasons are recorded."),
    ).toBeVisible();
  });
});
