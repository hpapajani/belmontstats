import { beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db/client";
import { athlete, rosterEntry, season, team } from "@/schema";
import { executeTool, getAthleteStats, getTeamSchedule } from "@/lib/ai-search/tools";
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

describe("ai-search tools", () => {
  beforeEach(async () => {
    await resetDb();
  });

  it("getAthleteStats returns [] for no match", async () => {
    expect(await getAthleteStats("Nobody Here")).toEqual([]);
  });

  it("getAthleteStats returns a single match's rollup", async () => {
    const teamId = await seedTeam();
    const [a] = await db
      .insert(athlete)
      .values({ firstName: "Lena", lastName: "Wu", grade: 11 })
      .returning();
    await db.insert(rosterEntry).values({ athleteId: a!.id, teamId });

    const results = await getAthleteStats("Lena Wu");
    expect(results).toHaveLength(1);
    expect(results[0]?.firstName).toBe("Lena");
  });

  it("getAthleteStats returns ALL matches when a name is ambiguous (Issue 5)", async () => {
    const teamId = await seedTeam();
    const [a1] = await db
      .insert(athlete)
      .values({ firstName: "Sam", lastName: "Smith", grade: 9 })
      .returning();
    const [a2] = await db
      .insert(athlete)
      .values({ firstName: "Sam", lastName: "Smithers", grade: 12 })
      .returning();
    await db.insert(rosterEntry).values([
      { athleteId: a1!.id, teamId },
      { athleteId: a2!.id, teamId },
    ]);

    const results = await getAthleteStats("Sam Smith");
    // Substring match ("Smith" inside "Smithers" too) — both returned, not silently one.
    expect(results.length).toBeGreaterThanOrEqual(2);
  });

  it("getTeamSchedule returns a matching team's schedule", async () => {
    await seedTeam();
    const results = await getTeamSchedule("girls soccer");
    expect(results).toHaveLength(1);
    expect(results[0]?.sport).toBe("soccer");
  });

  it("executeTool dispatches to the right handler and formats output", async () => {
    await seedTeam();
    const result = (await executeTool("getTeamSchedule", {
      name: "girls soccer",
    })) as Array<{ team: string }>;
    expect(result[0]?.team).toBe("Girls Soccer");
  });

  it("executeTool returns an error object for an unknown tool name", async () => {
    const result = await executeTool("unknownTool", {});
    expect(result).toMatchObject({ error: expect.stringContaining("unknownTool") });
  });
});
