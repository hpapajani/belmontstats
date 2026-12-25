import { beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db/client";
import { season, team } from "@/schema";
import { createRosterEntry, getRosterDashboard } from "@/lib/db/roster-admin";
import { resetDb } from "../helpers/db";

async function seedTeam(sport: string, gender: "boys" | "girls"): Promise<string> {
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
    .values({ sport, gender, seasonId: seasonRow!.id })
    .returning();
  return teamRow!.id;
}

/** T026 (US7, FR-023): dashboard lists a zero-entry team as "needs a roster" and shows positive copy once every team has ≥1 entry. */
describe("getRosterDashboard", () => {
  beforeEach(async () => {
    await resetDb();
  });

  it("lists a zero-entry team under needsRoster", async () => {
    await seedTeam("soccer", "girls");

    const dashboard = await getRosterDashboard();

    expect(dashboard.needsRoster).toHaveLength(1);
    expect(dashboard.started).toHaveLength(0);
  });

  it("moves a team to started once it has ≥1 RosterEntry", async () => {
    const teamId = await seedTeam("soccer", "girls");
    await createRosterEntry({
      teamId,
      firstName: "Sarah",
      lastName: "Chen",
      classYear: new Date().getUTCFullYear() + 1,
      reuseAthleteId: null,
      ipAddress: "127.0.0.1",
    });

    const dashboard = await getRosterDashboard();

    expect(dashboard.needsRoster).toHaveLength(0);
    expect(dashboard.started).toHaveLength(1);
    expect(dashboard.started[0]?.count).toBe(1);
  });

  it("needsRoster is empty once every team has ≥1 entry (positive-confirmation case)", async () => {
    const t1 = await seedTeam("soccer", "girls");
    const t2 = await seedTeam("tennis", "boys");
    await createRosterEntry({
      teamId: t1,
      firstName: "A",
      lastName: "B",
      classYear: new Date().getUTCFullYear() + 3,
      reuseAthleteId: null,
      ipAddress: "127.0.0.1",
    });
    await createRosterEntry({
      teamId: t2,
      firstName: "C",
      lastName: "D",
      classYear: new Date().getUTCFullYear() + 3,
      reuseAthleteId: null,
      ipAddress: "127.0.0.1",
    });

    const dashboard = await getRosterDashboard();

    expect(dashboard.needsRoster).toEqual([]);
    expect(dashboard.started).toHaveLength(2);
  });
});
