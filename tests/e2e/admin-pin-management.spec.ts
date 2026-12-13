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

/** 003-v3-roadmap/admin-panel-ux User Story 2: PIN status visibility + safe/dangerous actions. */
test.describe("Admin games — PIN management", () => {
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

  test("PIN status shows on the list without opening the edit view", async ({ page }) => {
    await seedGame({ sport: "soccer", gender: "boys" });
    await page.goto("/admin/games");
    // Scoped to the games list row — the (closed, not-visible) edit
    // panel's own PIN status badge also exists in the DOM.
    await expect(page.locator("li").getByText("PIN active")).toBeVisible();
  });

  test("Regenerate issues a new PIN with no confirmation dialog", async ({ page }) => {
    await seedGame({ sport: "soccer", gender: "boys" });
    await page.goto("/admin/games");
    await page.getByRole("button", { name: /^Edit /i }).click();
    await page.getByRole("button", { name: "Regenerate" }).click();
    await expect(page.getByText(/New access code:/)).toBeVisible();
  });

  test("Revoke requires confirming a stated-consequence dialog before it fires", async ({
    page,
  }) => {
    await seedGame({ sport: "soccer", gender: "boys" });
    await page.goto("/admin/games");
    await page.getByRole("button", { name: /^Edit /i }).click();
    await page.getByRole("button", { name: "Revoke (no reissue)" }).click();

    const confirmDialog = page.locator('dialog[id^="revoke-confirm-"]');
    await expect(confirmDialog.getByText("Revoke this PIN?")).toBeVisible();

    // Cancel does nothing.
    await confirmDialog.getByRole("button", { name: "Cancel" }).click();
    await expect(confirmDialog).toBeHidden();
    await expect(page.locator("li").getByText("PIN active")).toBeVisible();

    // Confirming actually revokes.
    await page.getByRole("button", { name: "Revoke (no reissue)" }).click();
    await confirmDialog.getByRole("button", { name: "Revoke, no reissue" }).click();
    await expect(page.locator("li").getByText("PIN revoked")).toBeVisible();
  });
});
