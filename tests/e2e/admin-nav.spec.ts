import { test, expect } from "@playwright/test";
import crypto from "node:crypto";

/**
 * Reimplements lib/auth/admin-session.ts's signing logic locally rather
 * than importing that module — it top-level-imports `next/headers`,
 * which Playwright's own Node-based test runner (outside Next's runtime)
 * can't resolve, the same reasoning documented for `getClientIp()`.
 */
function buildSessionCookieValue(): string {
  const issuedAt = Date.now().toString();
  const signature = crypto
    .createHmac("sha256", process.env.ADMIN_SECRET!)
    .update(issuedAt)
    .digest("hex");
  return `${issuedAt}.${signature}`;
}

/** T1 (docs/v2/v2-design.md, FR-044/FR-045, Gate 2 checklist): mobile hamburger nav focus-trap + Escape. */
test.describe("Admin nav — mobile hamburger", () => {
  test.beforeEach(async ({ context }) => {
    await context.addCookies([
      {
        name: "admin_session",
        value: buildSessionCookieValue(),
        url: "http://localhost:3001",
      },
    ]);
    await context.setDefaultTimeout(10000);
  });

  test("Escape closes the menu and returns focus to the toggle; focus is trapped while open", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/admin/games");

    const toggle = page.getByRole("button", { name: "Open menu" });
    await expect(toggle).toBeVisible();
    await toggle.focus();
    await toggle.press("Enter");

    const dialog = page.locator("#admin-nav-menu");
    await expect(dialog).toBeVisible();

    // Focus trap: Tab cycles within the dialog's own controls, never
    // escaping to the page behind it — the native <dialog> element
    // enforces this, so this asserts the resulting active element stays
    // inside the dialog after multiple Tabs.
    for (let i = 0; i < 5; i++) {
      await page.keyboard.press("Tab");
      const activeInsideDialog = await page.evaluate(() => {
        const dialogEl = document.getElementById("admin-nav-menu");
        return dialogEl?.contains(document.activeElement) ?? false;
      });
      expect(activeInsideDialog).toBe(true);
    }

    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();

    const activeIsToggle = await page.evaluate(() => {
      return (
        document.activeElement?.getAttribute("aria-label") === "Open menu"
      );
    });
    expect(activeIsToggle).toBe(true);
  });

  test("aria-expanded reflects open/closed state", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/admin/games");

    const toggle = page.getByRole("button", { name: "Open menu" });
    await expect(toggle).toHaveAttribute("aria-expanded", "false");
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-expanded", "true");
  });
});
