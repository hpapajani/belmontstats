import { beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db/client";
import { athlete, game, season, team } from "@/schema";
import { searchAthletesAndGames } from "@/lib/db/search";
import { formatDisplayDate } from "@/lib/game/format-date";
import { resetDb } from "../helpers/db";

async function seedTeam(): Promise<string> {
  const [seasonRow] = await db
    .insert(season)
    .values({
      label: "Fall 2026",
      startDate: "2026-09-01",
      endDate: "2026-11-15",
      seasonType: "fall",
    })
    .returning();
  const [teamRow] = await db
    .insert(team)
    .values({ sport: "soccer", gender: "girls", seasonId: seasonRow!.id })
    .returning();
  return teamRow!.id;
}

describe("searchAthletesAndGames", () => {
  beforeEach(async () => {
    await resetDb();
  });

  it("returns [] for an empty query", async () => {
    expect(await searchAthletesAndGames("")).toEqual([]);
    expect(await searchAthletesAndGames("   ")).toEqual([]);
  });

  it("returns [] when nothing matches", async () => {
    await seedTeam();
    expect(await searchAthletesAndGames("Nobody Here")).toEqual([]);
  });

  it("finds a single athlete match by partial name", async () => {
    await db
      .insert(athlete)
      .values({ firstName: "Jordan", lastName: "Kim", grade: 10 });

    const results = await searchAthletesAndGames("jord");
    expect(results).toHaveLength(1);
    expect(results[0]).toMatchObject({ kind: "athlete", label: "Jordan Kim" });
  });

  it("finds a team match by sport/gender label", async () => {
    await seedTeam();
    const results = await searchAthletesAndGames("girls soccer");
    expect(results).toHaveLength(1);
    expect(results[0]?.kind).toBe("team");
  });

  it("finds a game match by opponent with sport and home/away prefix", async () => {
    const teamId = await seedTeam();
    await db.insert(game).values({
      teamId,
      opponent: "Weston",
      date: "2026-10-01",
      homeAway: "home",
      pinHash: "x",
    });

    const results = await searchAthletesAndGames("weston");
    expect(results).toHaveLength(1);
    expect(results[0]?.kind).toBe("game");
    expect(results[0]?.label).toBe(`Girls Soccer vs. Weston (${formatDisplayDate("2026-10-01")})`);
  });

  it("caps combined results at 5", async () => {
    for (let i = 0; i < 8; i++) {
      await db
        .insert(athlete)
        .values({ firstName: `Match${i}`, lastName: "Zebra", grade: 9 });
    }
    const results = await searchAthletesAndGames("zebra");
    expect(results).toHaveLength(5);
  });
});
