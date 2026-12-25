import { test, expect } from "@playwright/test";
import { resetDb } from "../helpers/db";
import { seedAthlete, seedGame } from "../helpers/seed";

/**
 * Live tracking (the phone-first screen for soccer, field hockey, lacrosse, ice hockey and basketball).
 *
 * Before running: the live-tracking migration must have been applied to the test schema
 *   node --env-file=.env scripts/migrate-live-tracking.ts
 *   node --env-file=.env scripts/clone-test-schema.ts
 * and .env.test needs CREW_SESSION_SECRET (32+ characters).
 *
 * "Playwright" drives a real browser like a person would: it types, clicks and reads the page.
 */
test.describe("Live tracking screen", () => {
  test.beforeEach(async () => {
    await resetDb();
  });

  /** Opens the live screen and gets past the access code + name step. */
  async function openLive(page: import("@playwright/test").Page, gameId: string, pin: string) {
    await page.goto(`/entry/${gameId}`);
    await page.getByLabel("Access code").fill(pin);
    await page.getByLabel("Your name or initials").fill("J. Smith");
    await page.getByRole("button", { name: "Start tracking" }).click();
    await expect(page.getByRole("tablist", { name: "Views" })).toBeVisible();
  }

  test("a wrong access code is refused and the tracker stays hidden", async ({ page }) => {
    const { gameId, teamId } = await seedGame({ sport: "soccer", gender: "boys" });
    await seedAthlete(teamId, { firstName: "Jane", lastName: "Doe" });

    await page.goto(`/entry/${gameId}`);
    await page.getByLabel("Access code").fill("000000");
    await page.getByLabel("Your name or initials").fill("J. Smith");
    await page.getByRole("button", { name: "Start tracking" }).click();

    await expect(page.locator('p[role="alert"]')).toBeVisible();
    await expect(page.getByRole("tablist", { name: "Views" })).not.toBeVisible();
  });

  test("Finish stays disabled until at least one play is recorded", async ({ page }) => {
    const { gameId, teamId, pin } = await seedGame({ sport: "soccer", gender: "boys" });
    await seedAthlete(teamId, { firstName: "Jane", lastName: "Doe" });

    await openLive(page, gameId, pin);
    await expect(page.getByRole("button", { name: "Finish game" })).toBeDisabled();
    await expect(page.getByRole("button", { name: /Nothing to undo/ })).toBeDisabled();
  });

  test("the old post-game form is still reachable as a fallback", async ({ page }) => {
    const { gameId, teamId } = await seedGame({ sport: "soccer", gender: "boys" });
    await seedAthlete(teamId);

    await page.goto(`/entry/${gameId}?form=classic`);
    await expect(page.getByRole("heading", { name: /Enter stats/ })).toBeVisible();
  });
});
