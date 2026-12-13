import { test, expect } from "@playwright/test";
import crypto from "node:crypto";
import { resetDb } from "../helpers/db";
import { seedGame } from "../helpers/seed";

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
    });

    await page.goto("/admin/games");
    await page.getByRole("button", { name: "New Game" }).click();
    // Scoped to the New Game dialog — an existing game's (closed)
    // GameEditPanel dialog is always present in the DOM too, and its own
    // Opponent/Date fields still count toward strict-mode locator
    // resolution even while closed.
    const newGameDialog = page
      .locator("dialog")
      .filter({ hasText: "New Game" });
    await newGameDialog.getByLabel("Opponent").fill("Brand New Rivals");
    await newGameDialog.getByLabel("Date").fill("2026-10-15");
    await newGameDialog.getByRole("button", { name: "Create" }).click();

    await expect(page.getByText(/Access code:/)).toBeVisible();
    await page.getByRole("button", { name: "Done" }).click();
    await expect(page.getByText(/vs Brand New Rivals/)).toBeVisible();
  });

  test("attempting an exact duplicate is rejected", async ({ page }) => {
    await seedGame({
      sport: "soccer",
      gender: "boys",
      opponent: "Weston",
      date: "2026-10-01",
    });

    await page.goto("/admin/games");
    await page.getByRole("button", { name: "New Game" }).click();
    const newGameDialog = page
      .locator("dialog")
      .filter({ hasText: "New Game" });
    await newGameDialog.getByLabel("Opponent").fill("Weston");
    await newGameDialog.getByLabel("Date").fill("2026-10-01");
    await newGameDialog.getByRole("button", { name: "Create" }).click();

    await expect(newGameDialog.getByRole("alert")).toBeVisible();
    await expect(page.getByText(/Access code:/)).not.toBeVisible();
  });
});
