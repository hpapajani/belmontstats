import { test, expect } from "@playwright/test";
import { resetDb } from "../helpers/db";

/**
 * 003-v3-roadmap/search-architecture User Story 3 (T025): one search box,
 * not two. Complements search-autocomplete.spec.ts's "exactly one input"
 * check with the routing half of the dual-behavior contract — submitting a
 * full question (no suggestion picked) must reach the NL answer path
 * (`/api/search`), never the autocomplete endpoint.
 */
test.describe("Search — single box, dual behavior", () => {
  test.beforeEach(async () => {
    await resetDb();
  });

  test("homepage presents exactly one search input", async ({ page }) => {
    await page.goto("/");
    const inputs = page.getByRole("combobox");
    await expect(inputs).toHaveCount(1);
  });

  test("submitting a full question routes to /api/search, not autocomplete", async ({
    page,
  }) => {
    await page.goto("/search");
    await page.waitForLoadState("networkidle");

    const searchResponsePromise = page.waitForResponse(
      (response) =>
        response.url().includes("/api/search") &&
        !response.url().includes("/api/search/autocomplete") &&
        response.request().method() === "POST",
    );

    await page
      .getByLabel("Your question")
      .fill("How many goals has Riley Nakamura scored this season?");
    await page.getByRole("button", { name: "Ask" }).click();

    const searchResponse = await searchResponsePromise;
    expect(searchResponse.request().method()).toBe("POST");

    // The chat renders a sentence, a notice (decline, limit, clarify) or an error paragraph.
    const answer = page.locator(".sx-sentence, .sx-notice");
    const error = page.locator('p[role="alert"]');
    await expect(answer.or(error).first()).toBeVisible({ timeout: 20000 });
  });
});
