import { test, expect } from "@playwright/test";
import { eq } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { athlete } from "@/schema";
import { resetDb } from "../helpers/db";
import { seedAthlete, seedGame } from "../helpers/seed";

/**
 * 003-v3-roadmap/design-overhaul User Story 5 (T030): alumni page renders
 * the sparse-state message when the underlying data has few/no graduated
 * athletes — a fresh DB (no athletes at all) is the simplest such case.
 */
test.describe("Alumni page", () => {
  test.beforeEach(async () => {
    await resetDb();
  });

  test("shows the sparse-state message when no alumni exist yet", async ({
    page,
  }) => {
    await page.goto("/alumni");
    await expect(
      page.getByText(
        "Building the alumni list — check back as more athletes graduate.",
      ),
    ).toBeVisible();
  });

  test("groups a graduated athlete under their sport", async ({ page }) => {
    const { teamId } = await seedGame({ sport: "soccer", gender: "girls" });
    await seedAthlete(teamId, { firstName: "Riley", lastName: "Graduate" });
    await db
      .update(athlete)
      .set({ classYear: new Date().getUTCFullYear() - 1 }) // already graduated
      .where(eq(athlete.firstName, "Riley"));

    await page.goto("/alumni");
    await expect(page.getByRole("heading", { name: "Soccer" })).toBeVisible();
    await expect(page.getByText("Riley Graduate (Girls)")).toBeVisible();
  });
});
