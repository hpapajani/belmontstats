import { beforeEach, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import { db } from "@/lib/db/client";
import {
  game,
  gamePendingResult,
  gameStatCrossCountry,
  season,
  team,
} from "@/schema";
import { backfillMileSplitTeam } from "@/lib/scraper/milesplit-backfill";
import type { ExternalStatSource } from "@/lib/scraper/types";
import { resetDb } from "../helpers/db";
import { seedAthlete } from "../helpers/seed";

/**
 * T079/T080 (US6, FR-013, FR-014, FR-016, FR-026). Uses a fake
 * ExternalStatSource, same reasoning as tests/integration/
 * maxpreps-backfill.test.ts — this verifies the backfill's own dedup/
 * Game-creation/attribution logic, not a third party's page markup
 * (that's tests/unit/milesplit-parser.test.ts's job, against real
 * fixtures).
 */
describe("backfillMileSplitTeam", () => {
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
      .values({
        sport: "cross_country",
        gender: "boys",
        seasonId: seasonRow!.id,
      })
      .returning();
    return teamRow!.id;
  }

  it("inserts individual per-athlete event results attributed to the correct team, creating the Game since none exists yet", async () => {
    const teamId = await seed2025SeasonTeam();
    const athleteId = await seedAthlete(teamId, {
      firstName: "Kira",
      lastName: "Van Kelsted",
    });

    const fakeSource: ExternalStatSource = {
      fetchResults: vi.fn().mockResolvedValue([
        {
          date: "2025-09-09",
          opponent: "ML-12 Wk 1: Belmont @ Stoneham",
          athleteResults: [
            {
              athleteName: "Kira Van Kelsted",
              eventName: "5000 Meter Run",
              resultValue: 1233,
              place: 1,
            },
          ],
        },
      ]),
    };

    const result = await backfillMileSplitTeam(
      fakeSource,
      "cross_country",
      "boys",
      "https://ma.milesplit.com/teams/19194-belmont-high-school?year=2025",
    );
    expect(result.meetsInserted).toBe(1);
    expect(result.athletesAttached).toBe(1);

    const games = await db
      .select()
      .from(game)
      .where(eq(game.date, "2025-09-09"));
    expect(games).toHaveLength(1);
    expect(games[0]?.opponent).toBe("ML-12 Wk 1: Belmont @ Stoneham");
    expect(games[0]?.gameStatus).toBe("stats_synced");

    const rows = await db
      .select()
      .from(gameStatCrossCountry)
      .where(eq(gameStatCrossCountry.gameId, games[0]!.id));
    expect(rows).toHaveLength(1);
    expect(rows[0]?.athleteId).toBe(athleteId);
    expect(rows[0]?.timeSeconds).toBe(1233);
  });

  it("does not create a duplicate Game when re-run for the same meet (FR-014/FR-026)", async () => {
    const teamId = await seed2025SeasonTeam();
    await seedAthlete(teamId, { firstName: "Kira", lastName: "Van Kelsted" });

    const fakeSource: ExternalStatSource = {
      fetchResults: vi.fn().mockResolvedValue([
        {
          date: "2025-09-09",
          opponent: "ML-12 Wk 1: Belmont @ Stoneham",
          athleteResults: [
            {
              athleteName: "Kira Van Kelsted",
              eventName: "5000 Meter Run",
              resultValue: 1233,
              place: 1,
            },
          ],
        },
      ]),
    };

    await backfillMileSplitTeam(
      fakeSource,
      "cross_country",
      "boys",
      "https://example.com?year=2025",
    );
    const second = await backfillMileSplitTeam(
      fakeSource,
      "cross_country",
      "boys",
      "https://example.com?year=2025",
    );

    expect(second.meetsInserted).toBe(0);
    expect(second.meetsAlreadyExisted).toBe(1);
    const games = await db
      .select()
      .from(game)
      .where(eq(game.date, "2025-09-09"));
    expect(games).toHaveLength(1);
  });

  it("counts an unmatched athlete name without blocking the rest of the meet's results", async () => {
    const teamId = await seed2025SeasonTeam();
    await seedAthlete(teamId, { firstName: "Known", lastName: "Runner" });

    const fakeSource: ExternalStatSource = {
      fetchResults: vi.fn().mockResolvedValue([
        {
          date: "2025-09-09",
          opponent: "Meet",
          athleteResults: [
            {
              athleteName: "Known Runner",
              eventName: "5000 Meter Run",
              resultValue: 1000,
            },
            {
              athleteName: "Nobody On Roster",
              eventName: "5000 Meter Run",
              resultValue: 1100,
            },
          ],
        },
      ]),
    };

    const result = await backfillMileSplitTeam(
      fakeSource,
      "cross_country",
      "boys",
      "https://example.com?year=2025",
    );
    expect(result.athletesAttached).toBe(1);
    expect(result.athletesUnmatched).toBe(1);

    // Gate 4 finding (2026-09-14): the unmatched result isn't discarded —
    // it's held for admin review (schema/pending-result.ts).
    const pending = await db.select().from(gamePendingResult);
    expect(pending).toHaveLength(1);
    expect(pending[0]?.athleteName).toBe("Nobody On Roster");
    expect(pending[0]?.resultValue).toBe(1100);
  });

  it("re-running before the pending name is resolved does not create duplicate pending rows", async () => {
    await seed2025SeasonTeam();
    const fakeSource: ExternalStatSource = {
      fetchResults: vi.fn().mockResolvedValue([
        {
          date: "2025-09-09",
          opponent: "Meet",
          athleteResults: [
            {
              athleteName: "Nobody On Roster",
              eventName: "5000 Meter Run",
              resultValue: 1100,
            },
          ],
        },
      ]),
    };

    await backfillMileSplitTeam(
      fakeSource,
      "cross_country",
      "boys",
      "https://example.com?year=2025",
    );
    await backfillMileSplitTeam(
      fakeSource,
      "cross_country",
      "boys",
      "https://example.com?year=2025",
    );

    const pending = await db.select().from(gamePendingResult);
    expect(pending).toHaveLength(1);
  });

  it("logs a failure without throwing when a team's page can't be parsed (FR-016)", async () => {
    await seed2025SeasonTeam();
    const failingSource: ExternalStatSource = {
      fetchResults: vi.fn().mockRejectedValue(new Error("API shape changed")),
    };

    const result = await backfillMileSplitTeam(
      failingSource,
      "cross_country",
      "boys",
      "https://example.com?year=2025",
    );
    expect(result.failed).toBe(true);
    expect(result.failureReason).toContain("API shape changed");
  });
});
