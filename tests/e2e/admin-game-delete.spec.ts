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
      date: TODAY,
    });

    await page.goto("/admin/games");
    // Delete lives in the row's "More actions" menu and asks with the game's name.
    const openDelete = async () => {
      await page.getByRole("button", { name: /^More actions for / }).first().click();
      await page.getByRole("menuitem", { name: "Delete game" }).click();
    };
    await openDelete();

    const confirmDialog = page.getByRole("dialog", { name: /^Delete .*Weston/ });
    await expect(confirmDialog).toBeVisible();

    // Cancel does nothing, the game is still on the list.
    await confirmDialog.getByRole("button", { name: "Cancel" }).click();
    await expect(confirmDialog).toBeHidden();
    await expect(page.getByText(/vs Weston/).first()).toBeVisible();

    // Confirming actually deletes.
    await openDelete();
    await confirmDialog.getByRole("button", { name: "Delete game", exact: true }).click();
    // The row is gone: its Edit button no longer exists.
    await expect(page.getByRole("button", { name: /^Edit / })).toHaveCount(0);

    // Gone from the public team page and box score too.
    await page.goto(`/team/${teamId}`);
    await expect(page.getByText(/vs\. Weston/)).toBeHidden();
    // The box score page streams (it has a loading screen), so the HTTP status is 200 even for a
    // missing game. What matters is that the visitor sees "not found" instead of a box score.
    await page.goto(`/box-score/${gameId}`);
    await expect(page.getByText("This page could not be found")).toBeVisible();
  });
});
