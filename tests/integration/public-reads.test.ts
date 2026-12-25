import { beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db/client";
import { game, season, team } from "@/schema";
import { getTeamSeasonHistory } from "@/lib/db/public-reads";
import { resetDb } from "../helpers/db";

/** T007 — cross-season query behind the team page's season dropdown and Program History page. */
describe("getTeamSeasonHistory", () => {
  beforeEach(async () => {
    await resetDb();
  });

  async function seedSeasonTeam(label: string, startDate: string) {
    const [seasonRow] = await db
      .insert(season)
      .values({
        label,
        startDate,
        endDate: "2099-12-31",
        seasonType: "fall",
      })
      .returning();
    const [teamRow] = await db
      .insert(team)
      .values({ sport: "soccer", gender: "girls", seasonId: seasonRow!.id })
      .returning();
    return teamRow!.id;
  }

  it("returns every season's Team, most-recent-season-first", async () => {
    await seedSeasonTeam("Fall 2024", "2024-09-01");
    await seedSeasonTeam("Fall 2026", "2026-09-01");
    await seedSeasonTeam("Fall 2025", "2025-09-01");

    const history = await getTeamSeasonHistory("soccer", "girls");

    expect(history.map((h) => h.seasonLabel)).toEqual([
      "Fall 2026",
      "Fall 2025",
      "Fall 2024",
    ]);
  });

  it("computes win/loss/tie record per season from that season's own games", async () => {
    const teamId = await seedSeasonTeam("Fall 2026", "2026-09-01");
    await db.insert(game).values([
      {
        teamId,
        opponent: "A",
        date: "2026-09-05",
        homeAway: "home",
        pinHash: "x",
        teamScore: 3,
        opponentScore: 1,
      },
      {
        teamId,
        opponent: "B",
        date: "2026-09-12",
        homeAway: "away",
        pinHash: "x",
        teamScore: 0,
        opponentScore: 2,
      },
      {
        teamId,
        opponent: "C",
        date: "2026-09-19",
        homeAway: "home",
        pinHash: "x",
        teamScore: 1,
        opponentScore: 1,
      },
      // No score yet — must not count toward any bucket.
      {
        teamId,
        opponent: "D",
        date: "2026-09-26",
        homeAway: "home",
        pinHash: "x",
      },
    ]);

    const history = await getTeamSeasonHistory("soccer", "girls");

    expect(history).toHaveLength(1);
    expect(history[0]).toMatchObject({ wins: 1, losses: 1, ties: 1 });
  });

  it("returns an empty array for a sport/gender with no seasons at all", async () => {
    const history = await getTeamSeasonHistory("lacrosse", "boys");
    expect(history).toEqual([]);
  });
});
