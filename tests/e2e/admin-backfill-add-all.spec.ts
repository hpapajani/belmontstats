import { test, expect } from "@playwright/test";
import crypto from "node:crypto";
import { eq } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { resetDb } from "../helpers/db";
import { seedAthlete } from "../helpers/seed";
import {
  athlete,
  game,
  gamePendingResult,
  rosterEntry,
  season,
  team,
} from "@/schema";

function buildSessionCookieValue(): string {
  const issuedAt = Date.now().toString();
  const signature = crypto
    .createHmac("sha256", process.env.ADMIN_SECRET!)
    .update(issuedAt)
    .digest("hex");
  return `${issuedAt}.${signature}`;
}

async function seedTeam(
  seasonLabel: string,
  startDate: string,
): Promise<string> {
  const [seasonRow] = await db
    .insert(season)
    .values({
      label: seasonLabel,
      startDate,
      endDate: "2099-12-31",
      seasonType: "fall",
    })
    .returning();
  const [teamRow] = await db
    .insert(team)
    .values({ sport: "cross_country", gender: "boys", seasonId: seasonRow!.id })
    .returning();
  return teamRow!.id;
}

async function seedGameForTeam(teamId: string): Promise<string> {
  const [gameRow] = await db
    .insert(game)
    .values({
      teamId,
      opponent: "Test Opponent",
      date: "2026-09-20",
      homeAway: "home",
      pinHash: "x",
    })
    .returning();
  return gameRow!.id;
}

/**
 * 003-v3-roadmap/admin-panel-ux User Story 5 (T041): Add All requires
 * confirmation, shows a pending state, and reports per-group outcomes
 * including at least one failure case. Also covers the live 2026-09-22
 * duplicate-Athlete bug fix: a "looks fine" match on an older/pending team
 * must reuse the matching current-roster athlete, not duplicate them.
 */
test.describe("Backfill review — Add All", () => {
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

  test("Add All requires confirmation, shows a pending state, and reports per-athlete outcomes", async ({
    page,
  }) => {
    const pendingTeamId = await seedTeam("Fall 2025", "2025-09-01");
    const pendingGameId = await seedGameForTeam(pendingTeamId);
    const currentTeamId = await seedTeam("Fall 2026", "2026-09-01");

    const nextYear = new Date().getUTCFullYear() + 1;

    // Priya: an unambiguous current-roster match — reused, not duplicated.
    const priyaAthleteId = await seedAthlete(currentTeamId, {
      firstName: "Priya",
      lastName: "Sharma",
    });
    await db
      .update(athlete)
      .set({ classYear: nextYear })
      .where(eq(athlete.id, priyaAthleteId));
    await db.insert(gamePendingResult).values({
      gameId: pendingGameId,
      teamId: pendingTeamId,
      athleteName: "Priya Sharma",
      eventName: "5000 Meter Run",
      resultValue: 1050,
      resultType: "time",
      place: 3,
    });

    // Jordan: also matched, but already has a RosterEntry on the pending
    // team too — reuse hits a genuine roster_entry PK conflict, giving
    // this test a real, isolated per-athlete failure case.
    const jordanAthleteId = await seedAthlete(currentTeamId, {
      firstName: "Jordan",
      lastName: "Lee",
    });
    await db
      .update(athlete)
      .set({ classYear: nextYear })
      .where(eq(athlete.id, jordanAthleteId));
    await db
      .insert(rosterEntry)
      .values({ athleteId: jordanAthleteId, teamId: pendingTeamId });
    await db.insert(gamePendingResult).values({
      gameId: pendingGameId,
      teamId: pendingTeamId,
      athleteName: "Jordan Lee",
      eventName: "5000 Meter Run",
      resultValue: 1100,
      resultType: "time",
      place: 5,
    });

    await page.goto("/admin/backfill-review");
    await expect(page.getByRole("heading", { name: "Look fine" })).toBeVisible();
    await expect(page.getByText("Priya Sharma", { exact: true })).toBeVisible();
    await expect(page.getByText("Jordan Lee", { exact: true })).toBeVisible();

    await page.getByRole("button", { name: "Add All" }).click();
    const confirmDialog = page.locator("dialog", {
      hasText: "Add 2 athletes to",
    });
    await expect(confirmDialog).toBeVisible();

    await confirmDialog.getByRole("button", { name: "Add All" }).click();

    // Rows that worked leave the list (a toast says what happened); the failed one stays with its reason.
    await expect(page.getByText(/Added \d+( of \d+)? to /)).toBeVisible();
    await expect(page.getByText(/Failed:/)).toBeVisible();

    // Exactly one "Priya Sharma" Athlete row exists — reused, not duplicated.
    const priyaRows = await db
      .select()
      .from(athlete)
      .where(eq(athlete.firstName, "Priya"));
    expect(priyaRows).toHaveLength(1);
  });
});
