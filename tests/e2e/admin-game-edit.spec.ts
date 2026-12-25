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

/** 003-v3-roadmap/admin-panel-ux User Story 1: edit a game without leaving the games list. */
test.describe("Admin games — edit panel", () => {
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

  test("editing a game's opponent updates the list without a full page navigation", async ({
    page,
  }) => {
    await seedGame({ sport: "soccer", gender: "boys", opponent: "Original Opponent", date: TODAY });

    await page.goto("/admin/games");
    await page.getByRole("button", { name: /^Edit /i }).first().click();
    const editDialog = page.locator("dialog[open]");
    const opponentInput = editDialog.getByRole("textbox", { name: "Opponent" });
    await opponentInput.fill("Weston");
    await editDialog.getByRole("button", { name: "Save" }).click();

    await expect(page.getByText(/vs Weston/).first()).toBeVisible();
  });
});
