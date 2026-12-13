import { beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db/client";
import { season, team } from "@/schema";
import { getTeamSchedule } from "@/lib/db/public-reads";
import { resetDb } from "../helpers/db";

/** T039 — Acceptance Scenario 4: a team with zero games shows an explicit empty state, not a blank table. */
describe("getTeamSchedule — empty states", () => {
  beforeEach(async () => {
    await resetDb();
  });

  it("returns zero games and zero roster entries for a brand-new team", async () => {
    const [seasonRow] = await db
      .insert(season)
      .values({
        label: "Fall 2026",
        startDate: "2026-09-01",
        endDate: "2026-11-30",
        seasonType: "fall",
      })
      .returning();
    const [teamRow] = await db
      .insert(team)
      .values({ sport: "soccer", gender: "girls", seasonId: seasonRow!.id })
      .returning();

    const data = await getTeamSchedule(teamRow!.id);

    expect(data?.games).toEqual([]);
    expect(data?.roster).toEqual([]);
  });

  it("returns null for a nonexistent team", async () => {
    const data = await getTeamSchedule("00000000-0000-0000-0000-000000000000");
    expect(data).toBeNull();
  });
});
