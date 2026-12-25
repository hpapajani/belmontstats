import { test, expect } from "@playwright/test";
import crypto from "node:crypto";

/**
 * 003-v3-roadmap/admin-panel-ux User Story 4 (T033): logout redirects and
 * ends the session; the public "Admin" link only shows when logged in.
 * Reimplements the session-cookie signing locally rather than importing
 * lib/auth/admin-session.ts — same next/headers-resolution reasoning as
 * admin-nav.spec.ts.
 */
function buildSessionCookieValue(): string {
  const issuedAt = Date.now().toString();
  const signature = crypto
    .createHmac("sha256", process.env.ADMIN_SECRET!)
    .update(issuedAt)
    .digest("hex");
  return `${issuedAt}.${signature}`;
}

test.describe("Admin logout + public Admin link visibility", () => {
  test("the public Admin link is absent when logged out", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("link", { name: "Admin" })).not.toBeVisible();
  });

  test("the public Admin link appears when logged in, and logout removes both the session and the link", async ({
    page,
    context,
  }) => {
    await context.addCookies([
      {
        name: "admin_session",
        value: buildSessionCookieValue(),
        url: "http://localhost:3001",
      },
    ]);

    await page.goto("/");
    await expect(page.getByRole("link", { name: "Admin" })).toBeVisible();

    await page.goto("/admin/games");
    await page.waitForLoadState("networkidle");
    await page.getByRole("button", { name: "Log out" }).click();
    // next dev compiles a Server Action lazily on its first-ever POST,
    // which happens *during* this click — no page-load signal predicts
    // it (dev-only cost, same reasoning as search-question.spec.ts's
    // generous timeout for a slow first real interaction).
    await expect(page).toHaveURL(/\/admin\/login$/, { timeout: 20000 });

    // Visiting a protected page again redirects back to login — session is gone.
    await page.goto("/admin/games");
    await expect(page).toHaveURL(/\/admin\/login$/);

    await page.goto("/");
    await expect(page.getByRole("link", { name: "Admin" })).not.toBeVisible();
  });
});
