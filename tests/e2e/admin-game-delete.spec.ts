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

/** admin-panel-ux delete-game feature: confirmation-gated soft-delete. */
test.describe("Admin games — delete", () => {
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

  test("Delete requires confirming a stated-consequence dialog, then removes the game from the list and public site", async ({
    page,
  }) => {
    const { gameId, teamId } = await seedGame({
      sport: "soccer",
      gender: "boys",
      opponent: "Weston (MA)",
    });

    await page.goto("/admin/games");
    await page.getByRole("button", { name: /^Edit /i }).click();
    await page.getByRole("button", { name: "Delete game" }).click();

    const confirmDialog = page.locator('dialog[id^="delete-confirm-"]');
    await expect(confirmDialog.getByText("Delete this game?")).toBeVisible();

    // Cancel does nothing — the game is still on the list.
    await confirmDialog.getByRole("button", { name: "Cancel" }).click();
    await expect(confirmDialog).toBeHidden();
    await expect(page.getByText(/vs Weston/)).toBeVisible();

    // Confirming actually deletes.
    await page.getByRole("button", { name: "Delete game" }).click();
    await confirmDialog
      .getByRole("button", { name: "Delete game", exact: true })
      .click();
    await expect(page.getByText(/vs Weston/)).toBeHidden();

    // Gone from the public team page and box score too.
    await page.goto(`/team/${teamId}`);
    await expect(page.getByText(/vs\. Weston/)).toBeHidden();
    const boxScoreResponse = await page.goto(`/box-score/${gameId}`);
    expect(boxScoreResponse?.status()).toBe(404);
  });
});
