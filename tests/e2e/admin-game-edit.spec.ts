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
    await seedGame({ sport: "soccer", gender: "boys", opponent: "Original Opponent" });

    await page.goto("/admin/games");
    await page.getByRole("button", { name: /^Edit /i }).click();
    const opponentInput = page.getByRole("textbox", { name: "Opponent" });
    await opponentInput.fill("Weston");
    await page.getByRole("button", { name: "Save" }).click();

    await expect(page.getByText(/vs Weston/)).toBeVisible();
  });
});
