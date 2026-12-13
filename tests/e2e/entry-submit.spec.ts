import { test, expect } from "@playwright/test";
import { resetDb } from "../helpers/db";
import { seedAthlete, seedGame } from "../helpers/seed";

/** T033 — crew opens the entry link, submits stats, sees confirmation. */
test.describe("Stats crew entry form", () => {
  test.beforeEach(async () => {
    await resetDb();
  });

  test("submits a box score and sees a confirmation", async ({ page }) => {
    const { gameId, teamId, pin } = await seedGame({
      sport: "soccer",
      gender: "boys",
    });
    await seedAthlete(teamId, { firstName: "Jane", lastName: "Doe" });

    await page.goto(`/entry/${gameId}?form=classic`);
    await expect(
      page.getByRole("heading", { name: /Enter stats/ }),
    ).toBeVisible();

    // Stat fields must not be visible before a valid access code is checked.
    await expect(page.getByLabel("Goals")).not.toBeVisible();

    await page.getByLabel("Access code").fill(pin);
    await page.getByRole("button", { name: "Continue" }).click();

    await expect(page.getByLabel("Goals")).toBeVisible();
    await page.getByLabel("Your name or initials").fill("J. Smith");
    await page.getByLabel("Goals").fill("2");
    await page.getByLabel("Assists").fill("1");
    await page.getByRole("button", { name: "Submit" }).click();

    await expect(page.getByRole("status")).toContainText("Box score saved");
  });

  test("blocks an empty submission with an inline message", async ({
    page,
  }) => {
    const { gameId, teamId, pin } = await seedGame({
      sport: "soccer",
      gender: "boys",
    });
    await seedAthlete(teamId);

    await page.goto(`/entry/${gameId}?form=classic`);
    await page.getByLabel("Access code").fill(pin);
    await page.getByRole("button", { name: "Continue" }).click();

    await page.getByLabel("Your name or initials").fill("J. Smith");
    await page.getByRole("button", { name: "Submit" }).click();

    // page.getByRole("alert") also matches Next.js's own route-announcer
    // div, hence the more specific selector for our error <p>.
    await expect(page.locator('p[role="alert"]')).toContainText(
      "Enter at least one statistic before submitting",
    );
  });

  test("rejects an invalid access code before revealing any stat fields", async ({
    page,
  }) => {
    const { gameId, teamId } = await seedGame({
      sport: "soccer",
      gender: "boys",
    });
    await seedAthlete(teamId);

    await page.goto(`/entry/${gameId}?form=classic`);
    await page.getByLabel("Access code").fill("000000");
    await page.getByRole("button", { name: "Continue" }).click();

    // page.getByRole("alert") also matches Next.js's own route-announcer
    // div, hence the more specific selector for our error <p>.
    await expect(page.locator('p[role="alert"]')).toContainText(
      "This link is invalid or expired",
    );
    await expect(page.getByLabel("Goals")).not.toBeVisible();
  });
});
