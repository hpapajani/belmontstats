import { test, expect } from "@playwright/test";
import { resetDb } from "../helpers/db";
import { seedAthlete, seedGame } from "../helpers/seed";

/**
 * 003-v3-roadmap/design-overhaul User Story 2 (T023): every existing
 * public page presents one column under 860px and a multi-part layout
 * at/above it, with no horizontal scroll/overlap at either width
 * (quickstart.md Scenario 6). Covers the 3 pages not already covered by
 * team-page.spec.ts's own viewport test (home, box score, athlete) plus
 * search, per the task's explicit page list.
 */
test.describe("Mobile pass — no horizontal overflow at 375px or 1280px", () => {
  test.beforeEach(async () => {
    await resetDb();
  });

  async function expectNoHorizontalOverflow(
    page: import("@playwright/test").Page,
  ) {
    const overflow = await page.evaluate(() => {
      return (
        document.documentElement.scrollWidth >
        document.documentElement.clientWidth + 1
      );
    });
    expect(overflow).toBe(false);
  }

  test("home page: no horizontal overflow at 375px or 1280px", async ({
    page,
  }) => {
    await seedGame({
      sport: "soccer",
      gender: "girls",
      opponent: "A Very Long Opponent Name That Could Wrap Awkwardly",
    });

    await page.setViewportSize({ width: 375, height: 800 });
    await page.goto("/");
    await expectNoHorizontalOverflow(page);

    await page.setViewportSize({ width: 1280, height: 900 });
    await page.reload();
    await expectNoHorizontalOverflow(page);
  });

  test("box score page: no horizontal overflow at 375px or 1280px", async ({
    page,
  }) => {
    const { gameId } = await seedGame({ sport: "soccer", gender: "girls" });

    await page.setViewportSize({ width: 375, height: 800 });
    await page.goto(`/box-score/${gameId}`);
    await expectNoHorizontalOverflow(page);

    await page.setViewportSize({ width: 1280, height: 900 });
    await page.reload();
    await expectNoHorizontalOverflow(page);
  });

  test("athlete page: no horizontal overflow at 375px or 1280px", async ({
    page,
  }) => {
    const { teamId } = await seedGame({ sport: "soccer", gender: "girls" });
    const athleteId = await seedAthlete(teamId, {
      firstName: "Priya",
      lastName: "Sharma",
    });

    await page.setViewportSize({ width: 375, height: 800 });
    await page.goto(`/athlete/${athleteId}`);
    await expectNoHorizontalOverflow(page);

    await page.setViewportSize({ width: 1280, height: 900 });
    await page.reload();
    await expectNoHorizontalOverflow(page);
  });

  test("search page: no horizontal overflow at 375px or 1280px", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 375, height: 800 });
    await page.goto("/search");
    await expectNoHorizontalOverflow(page);

    await page.setViewportSize({ width: 1280, height: 900 });
    await page.reload();
    await expectNoHorizontalOverflow(page);
  });
});
