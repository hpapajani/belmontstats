import { beforeEach, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { game, season, team } from "@/schema";
import { backfillTeam } from "@/lib/scraper/maxpreps-backfill";
import type { ExternalScheduleSource } from "@/lib/scraper/types";
import { resetDb } from "../helpers/db";

/**
 * T074/T075 (US5, FR-012, FR-014, FR-016, FR-026). Uses a fake
 * ExternalScheduleSource, same reasoning as tests/integration/
 * scraper.test.ts — this verifies the backfill's own dedup/skip/insert
 * logic, not a third party's page markup (that's tests/unit/
 * maxpreps-parser.test.ts's job, against a real fixture).
 */
describe("backfillTeam", () => {
  beforeEach(async () => {
    await resetDb();
  });

  async function seed2025SeasonTeam() {
    const [seasonRow] = await db
      .insert(season)
      .values({
        label: "Fall 2025",
        startDate: "2025-09-01",
        endDate: "2025-11-15",
        seasonType: "fall",
      })
      .returning();
    const [teamRow] = await db
      .insert(team)
      .values({ sport: "soccer", gender: "boys", seasonId: seasonRow!.id })
      .returning();
    return teamRow!.id;
  }

  it("inserts a final_score_only game with score/opponent/date, and does not duplicate it on a second run", async () => {
    await seed2025SeasonTeam();
    const fakeSource: ExternalScheduleSource = {
      fetchSchedule: vi.fn().mockResolvedValue([
        {
          externalSourceId: "maxpreps-abc",
          opponent: "Rival High",
          date: "2025-09-20",
          homeAway: "home",
          teamScore: 3,
          opponentScore: 1,
        },
      ]),
    };

    const first = await backfillTeam(
      fakeSource,
      "soccer",
      "boys",
      "https://example.com/soccer/25-26/schedule/",
    );
    expect(first.inserted).toBe(1);
    expect(first.skippedDuplicate).toBe(0);

    const rows = await db
      .select()
      .from(game)
      .where(eq(game.opponent, "Rival High"));
    expect(rows).toHaveLength(1);
    expect(rows[0]?.date).toBe("2025-09-20");
    expect(rows[0]?.teamScore).toBe(3);
    expect(rows[0]?.opponentScore).toBe(1);
    expect(rows[0]?.gameStatus).toBe("final_score_only");
    expect(rows[0]?.pinHash).toBeTruthy();

    // Re-running the exact same fetch result must not create a duplicate
    // (FR-014/FR-026's (team, date, opponent) dedup key).
    const second = await backfillTeam(
      fakeSource,
      "soccer",
      "boys",
      "https://example.com/soccer/25-26/schedule/",
    );
    expect(second.inserted).toBe(0);
    expect(second.skippedDuplicate).toBe(1);

    const rowsAfter = await db
      .select()
      .from(game)
      .where(eq(game.opponent, "Rival High"));
    expect(rowsAfter).toHaveLength(1);
  });

  it("skips a result with no reported score (FR-012 is final scores only)", async () => {
    await seed2025SeasonTeam();
    const fakeSource: ExternalScheduleSource = {
      fetchSchedule: vi.fn().mockResolvedValue([
        {
          externalSourceId: "maxpreps-no-result",
          opponent: "Never Played High",
          date: "2025-10-01",
          homeAway: "away",
          // no teamScore/opponentScore — unplayed/unreported
        },
      ]),
    };

    const result = await backfillTeam(
      fakeSource,
      "soccer",
      "boys",
      "https://example.com/soccer/25-26/schedule/",
    );
    expect(result.inserted).toBe(0);
    expect(result.skippedNoScore).toBe(1);

    const rows = await db.select().from(game);
    expect(rows).toHaveLength(0);
  });

  it("logs a failure and reports it without throwing when a team's page can't be parsed, so the rest of a multi-team run can continue (FR-016)", async () => {
    await seed2025SeasonTeam();
    const failingSource: ExternalScheduleSource = {
      fetchSchedule: vi
        .fn()
        .mockRejectedValue(new Error("page structure changed")),
    };

    const result = await backfillTeam(
      failingSource,
      "soccer",
      "boys",
      "https://example.com/soccer/25-26/schedule/",
    );
    expect(result.failed).toBe(true);
    expect(result.failureReason).toContain("page structure changed");

    const rows = await db.select().from(game);
    expect(rows).toHaveLength(0);
  });

  it("fails clearly (not silently) when no 2025-26 Team row exists yet", async () => {
    // No seed2025SeasonTeam() call — simulates T077 not having run yet.
    const fakeSource: ExternalScheduleSource = { fetchSchedule: vi.fn() };

    const result = await backfillTeam(
      fakeSource,
      "soccer",
      "boys",
      "https://example.com/soccer/25-26/schedule/",
    );
    expect(result.failed).toBe(true);
    expect(fakeSource.fetchSchedule).not.toHaveBeenCalled();
  });
});
