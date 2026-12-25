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

  test("Code status shows on the list without opening the edit view", async ({ page }) => {
    await seedGame({ sport: "soccer", gender: "boys", date: TODAY, codeIssued: true });
    await page.goto("/admin/games");
    await expect(page.getByText(/Code issued/).first()).toBeVisible();
  });

  test("Replace code asks first, then shows the new code", async ({ page }) => {
    await seedGame({ sport: "soccer", gender: "boys", date: TODAY, codeIssued: true });
    await page.goto("/admin/games");
    await page.getByRole("button", { name: /^More actions for / }).first().click();
    await page.getByRole("menuitem", { name: "Replace code" }).click();

    const confirmDialog = page.getByRole("dialog", { name: /^Replace the crew code/ });
    await expect(confirmDialog).toBeVisible();
    await confirmDialog.getByRole("button", { name: "Replace code" }).click();
    await expect(page.getByRole("heading", { name: /Crew code/ })).toBeVisible();
  });

  test("Turn off code requires confirming a stated-consequence dialog before it fires", async ({
    page,
  }) => {
    await seedGame({ sport: "soccer", gender: "boys", date: TODAY, codeIssued: true });
    await page.goto("/admin/games");
    const openTurnOff = async () => {
      await page.getByRole("button", { name: /^More actions for / }).first().click();
      await page.getByRole("menuitem", { name: "Turn off code" }).click();
    };
    await openTurnOff();

    const confirmDialog = page.getByRole("dialog", { name: /^Turn off the crew code/ });
    await expect(confirmDialog.getByText(/will not be able to enter stats/)).toBeVisible();

    // Cancel does nothing.
    await confirmDialog.getByRole("button", { name: "Cancel" }).click();
    await expect(confirmDialog).toBeHidden();
    await expect(page.getByText(/Code issued/).first()).toBeVisible();

    // Confirming actually turns it off.
    await openTurnOff();
    await confirmDialog.getByRole("button", { name: "Turn off code" }).click();
    await expect(page.getByText("Revoked").first()).toBeVisible();
  });
});
