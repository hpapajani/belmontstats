import { beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db/client";
import { season, team } from "@/schema";
import { getAllTeams } from "@/lib/db/public-reads";
import { resetDb } from "../helpers/db";

/**
 * T011 (US1, FR-001): every seeded Team appears under the correct season
 * heading — the Independent Test spec.md names for User Story 1.
 */
describe("getAllTeams — season grouping", () => {
  beforeEach(async () => {
    await resetDb();
  });

  it("groups every team under its correct season, ordered fall/winter/spring", async () => {
    const [fall] = await db
      .insert(season)
      .values({
        label: "Fall 2026",
        startDate: "2026-09-01",
        endDate: "2026-11-15",
        seasonType: "fall",
      })
      .returning();
    const [winter] = await db
      .insert(season)
      .values({
        label: "Winter 2026-27",
        startDate: "2026-11-16",
        endDate: "2027-02-28",
        seasonType: "winter",
      })
      .returning();
    const [spring] = await db
      .insert(season)
      .values({
        label: "Spring 2027",
        startDate: "2027-03-01",
        endDate: "2027-06-15",
        seasonType: "spring",
      })
      .returning();

    await db
      .insert(team)
      .values([
        { sport: "soccer", gender: "girls", seasonId: fall!.id },
        { sport: "track", gender: "boys", seasonId: winter!.id },
        { sport: "rugby", gender: "girls", seasonId: spring!.id },
      ]);

    const teams = await getAllTeams();

    expect(teams.map((t) => t.seasonType)).toEqual(["fall", "winter", "spring"]);
    expect(teams.find((t) => t.sport === "soccer")?.seasonType).toBe("fall");
    expect(teams.find((t) => t.sport === "track")?.seasonType).toBe("winter");
    expect(teams.find((t) => t.sport === "rugby")?.seasonType).toBe("spring");
  });

  it("treats indoor Track and Outdoor Track as two independent teams, not one", async () => {
    const [winter] = await db
      .insert(season)
      .values({
        label: "Winter 2026-27",
        startDate: "2026-11-16",
        endDate: "2027-02-28",
        seasonType: "winter",
      })
      .returning();
    const [spring] = await db
      .insert(season)
      .values({
        label: "Spring 2027",
        startDate: "2027-03-01",
        endDate: "2027-06-15",
        seasonType: "spring",
      })
      .returning();

    await db.insert(team).values([
      { sport: "track", gender: "boys", seasonId: winter!.id },
      { sport: "outdoor_track", gender: "boys", seasonId: spring!.id },
    ]);

    const teams = await getAllTeams();

    expect(teams).toHaveLength(2);
    expect(teams.find((t) => t.sport === "track")?.seasonType).toBe("winter");
    expect(teams.find((t) => t.sport === "outdoor_track")?.seasonType).toBe(
      "spring",
    );
  });
});
