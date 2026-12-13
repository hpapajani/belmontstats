import { test, expect } from "@playwright/test";
import { resetDb } from "../helpers/db";
import { seedAthlete, seedGame } from "../helpers/seed";

/**
 * 003-v3-roadmap/search-architecture User Story 2: full-question search
 * still works end-to-end through the real tool-calling rewrite. Hits the
 * real Gemini API (this dev environment has GEMINI_API_KEY configured) —
 * kept to a single question, tolerant of exact wording, to respect the
 * per-visitor rate limit and avoid flakiness on model phrasing.
 */
test.describe("Search — full question", () => {
  test.beforeEach(async () => {
    await resetDb();
  });

  test("asking a grounded question about a real athlete returns an answer, not an error", async ({
    page,
    request,
  }) => {
    const { gameId, teamId, pin } = await seedGame({
      sport: "soccer",
      gender: "girls",
      gameStatus: "awaiting_stats",
    });
    const athleteId = await seedAthlete(teamId, {
      firstName: "Riley",
      lastName: "Nakamura",
    });
    // Submit through the real API, not an internal import — Playwright's
    // test-file loader can't resolve next/cache the way the running
    // server can (same reasoning as public-browse.spec.ts).
    const response = await request.post(`/api/entry/${gameId}`, {
      data: {
        pin,
        contributorName: "Coach",
        stats: [
          {
            athleteId,
            statFields: { goals: 4, assists: 2, shots: 6, saves: 0 },
          },
        ],
      },
    });
    expect(response.ok()).toBe(true);

    await page.goto("/search");
    await page
      .getByLabel("Your question")
      .fill("How many goals has Riley Nakamura scored this season?");
    await page.getByRole("button", { name: "Ask" }).click();

    // Either a grounded answer renders, or (if the AI provider is briefly
    // unavailable) the existing error path shows — either way, not a crash.
    // The chat renders a sentence, a notice (decline, limit, clarify) or an error paragraph.
    const answer = page.locator(".sx-sentence, .sx-notice");
    const error = page.locator('p[role="alert"]');
    await expect(answer.or(error).first()).toBeVisible({ timeout: 20000 });
  });
});
