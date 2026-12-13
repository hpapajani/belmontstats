import { test, expect } from "@playwright/test";
import { eq } from "drizzle-orm";
import { db } from "../../lib/db/client";
import { game } from "../../schema";
import { resetDb } from "../helpers/db";
import { seedAthlete, seedGame } from "../helpers/seed";

/** T042 — home → team → schedule → box score navigation (SC-001: 3 clicks or fewer). */
test.describe("Public browsing", () => {
  test.beforeEach(async () => {
    await resetDb();
  });

  test("navigates from home to a recorded box score", async ({
    page,
    request,
  }) => {
    const { gameId, teamId, pin } = await seedGame({
      sport: "soccer",
      gender: "boys",
    });
    const today = new Date().toISOString().slice(0, 10);
    await db.update(game).set({ date: today }).where(eq(game.id, gameId));
    const athleteId = await seedAthlete(teamId, {
      firstName: "Jane",
      lastName: "Doe",
    });

    // Submit through the real API (not an internal import) — Next's
    // module resolution (next/cache etc.) only works inside the actual
    // running server, not Playwright's own test-file loader.
    const response = await request.post(`/api/entry/${gameId}`, {
      data: {
        pin,
        contributorName: "J. Smith",
        stats: [{ athleteId, statFields: { goals: 2, assists: 1 } }],
      },
    });
    expect(response.ok()).toBe(true);

    await page.goto("/");
    await expect(page.getByText(/Test Opponent/)).toBeVisible();

    await page.getByRole("link", { name: "Boys Soccer" }).click();
    await expect(
      page.getByRole("heading", { name: "Boys Soccer" }),
    ).toBeVisible();
    await expect(page.getByText("Jane Doe")).toBeVisible();

    await page.getByRole("link", { name: new RegExp(today) }).click();
    await expect(
      page.getByRole("heading", { name: /vs\. Test Opponent/ }),
    ).toBeVisible();
    await expect(page.getByText("Stats recorded")).toBeVisible();
    await expect(page.getByRole("cell", { name: "Jane Doe" })).toBeVisible();
  });

  test("shows 'no games scheduled yet' for a team with no games", async ({
    page,
  }) => {
    const { teamId } = await seedGame({ sport: "soccer", gender: "girls" });
    // Remove the auto-created game so the team truly has none scheduled.
    await db.delete(game).where(eq(game.teamId, teamId));

    await page.goto(`/team/${teamId}`);
    // Wording updated in 003-v3-roadmap/design-overhaul (FR edge case:
    // "No games yet this season.") — shown in both the highlight strip and
    // the schedule section now, so assert at least one is visible rather
    // than a single unique match.
    await expect(page.getByText("No games yet this season.").first()).toBeVisible();
  });

  test("shows 'stats pending' for a played game with no submission", async ({
    page,
  }) => {
    const { gameId } = await seedGame({ sport: "soccer", gender: "boys" });
    await db
      .update(game)
      .set({ date: "2020-01-01" })
      .where(eq(game.id, gameId));

    await page.goto(`/box-score/${gameId}`);
    await expect(page.getByText("Stats pending")).toBeVisible();
  });
});
