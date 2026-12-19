import { test, expect } from "@playwright/test";
import crypto from "node:crypto";
import { resetDb } from "../helpers/db";
import { seedGame } from "../helpers/seed";

/** Today's date as YYYY-MM-DD. The Games page lists today's games in its first group, so seeded games use it. */
const TODAY = new Date().toISOString().slice(0, 10);

function buildSessionCookieValue(): string {
  const issuedAt = Date.now().toString();
  const signature = crypto
    .createHmac("sha256", process.env.ADMIN_SECRET!)
    .update(issuedAt)
    .digest("hex");
  return `${issuedAt}.${signature}`;
}

/** 003-v3-roadmap/admin-panel-ux User Story 3: manually create a game; duplicates rejected. */
test.describe("Admin games — new game creation", () => {
  test.beforeEach(async ({ context }) => {
    await resetDb();
    await context.addCookies([
      {
        name: "admin_session",
        value: buildSessionCookieValue(),
        url: "http://localhost:3001",
      },
    ]);
  });

  test("creating a game manually adds it to the list with a real access code", async ({
    page,
  }) => {
    await seedGame({
      sport: "soccer",
      gender: "boys",
      opponent: "Existing Opponent",
      date: TODAY,
    });

    await page.goto("/admin/games");
    await page.getByRole("button", { name: "Add game" }).click();
    // The open pop-up only (every game row also has a closed edit pop-up in the page).
    const addDialog = page.locator("dialog[open]");
    await addDialog.getByLabel("Team").selectOption({ index: 1 });
    await addDialog.getByLabel("Opponent").fill("Brand New Rivals");
    await addDialog.getByLabel("Date").fill(TODAY);
    await addDialog.getByRole("button", { name: "Add game" }).click();

    // A new game shows its crew code straight away.
    await expect(page.getByRole("heading", { name: /Crew code/ })).toBeVisible();
    await page.getByRole("button", { name: "Done" }).click();
    await expect(page.getByText(/vs Brand New Rivals/).first()).toBeVisible();
  });

  test("attempting an exact duplicate is rejected", async ({ page }) => {
    await seedGame({
      sport: "soccer",
      gender: "boys",
      opponent: "Weston",
      date: TODAY,
    });

    await page.goto("/admin/games");
    await page.getByRole("button", { name: "Add game" }).click();
    const addDialog = page.locator("dialog[open]");
    await addDialog.getByLabel("Team").selectOption({ index: 1 });
    await addDialog.getByLabel("Opponent").fill("Weston");
    await addDialog.getByLabel("Date").fill(TODAY);
    await addDialog.getByRole("button", { name: "Add game" }).click();

    await expect(addDialog.getByRole("alert")).toBeVisible();
    await expect(page.getByRole("heading", { name: /Crew code/ })).not.toBeVisible();
  });
});
