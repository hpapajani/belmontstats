import { test, expect } from "@playwright/test";
import { resetDb } from "../helpers/db";
import { seedGame } from "../helpers/seed";

/** design-overhaul follow-up: preview stops at the next scheduled game; "Show full schedule" reveals everything. */
test.describe("Team page — schedule preview", () => {
  test.beforeEach(async () => {
    await resetDb();
  });

  test("preview shows recent results and only the next scheduled game; expanding reveals the rest", async ({
    page,
  }) => {
    const { teamId } = await seedGame({
      sport: "soccer",
      gender: "boys",
      opponent: "Already Played",
      date: "2020-01-05",
      gameStatus: "stats_submitted",
    });
    await seedGame({
      sport: "soccer",
      gender: "boys",
      teamId,
      opponent: "Next Up",
      date: "2099-06-01",
      gameStatus: "scheduled",
    });
    await seedGame({
      sport: "soccer",
      gender: "boys",
      teamId,
      opponent: "Far Future One",
      date: "2099-06-08",
      gameStatus: "scheduled",
    });
    await seedGame({
      sport: "soccer",
      gender: "boys",
      teamId,
      opponent: "Far Future Two",
      date: "2099-06-15",
      gameStatus: "scheduled",
    });

    await page.goto(`/team/${teamId}`);

    const schedule = page.locator("section").filter({ hasText: "Schedule" });
    await expect(schedule.getByText("Already Played")).toBeVisible();
    await expect(schedule.getByText("Next Up")).toBeVisible();
    // Games scheduled beyond the immediate next one are not spoiled in the preview.
    await expect(schedule.getByText("Far Future One")).toBeHidden();
    await expect(schedule.getByText("Far Future Two")).toBeHidden();

    await schedule.getByRole("button", { name: /See full schedule/i }).first().click();
    await expect(schedule.getByText("Far Future One")).toBeVisible();
    await expect(schedule.getByText("Far Future Two")).toBeVisible();

    await schedule.getByRole("button", { name: "Show less" }).click();
    await expect(schedule.getByText("Far Future One")).toBeHidden();
  });

  test("no expand control when there's nothing beyond the preview window", async ({
    page,
  }) => {
    const { teamId } = await seedGame({
      sport: "soccer",
      gender: "girls",
      opponent: "Only Game",
      date: "2099-06-01",
      gameStatus: "scheduled",
    });

    await page.goto(`/team/${teamId}`);
    const schedule = page.locator("section").filter({ hasText: "Schedule" });
    await expect(schedule.getByText("Only Game")).toBeVisible();
    await expect(
      schedule.getByRole("button", { name: "See full schedule" }),
    ).toBeHidden();
  });
});
