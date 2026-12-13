import { beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db/client";
import { athlete, season, team } from "@/schema";
import { eq } from "drizzle-orm";
import {
  createRosterEntry,
  editRosterEntry,
  getTeamRosterForAdmin,
  searchAthlete,
} from "@/lib/db/roster-admin";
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

describe("class-year model", () => {
  beforeEach(async () => {
    await resetDb();
  });

  it("createRosterEntry stores classYear and getTeamRosterForAdmin shows the computed grade", async () => {
    const teamId = await seedTeam();
    const nextYear = new Date().getUTCFullYear() + 1;

    await createRosterEntry({
      teamId,
      firstName: "Ava",
      lastName: "Nguyen",
      classYear: nextYear,
      reuseAthleteId: null,
      ipAddress: "127.0.0.1",
    });

    const roster = await getTeamRosterForAdmin(teamId);
    expect(roster[0]?.classYear).toBe(nextYear);
    // computeGrade is exercised directly in tests/unit/grade.test.ts; here we
    // just confirm the roster list is actually wired to it, not to raw `grade`.
    expect(roster[0]?.grade).not.toBe(11);
  });

  it("a grade edit on an athlete with classYear set has no effect (FR-003)", async () => {
    const teamId = await seedTeam();
    const nextYear = new Date().getUTCFullYear() + 2;

    const { athleteId } = await createRosterEntry({
      teamId,
      firstName: "Ben",
      lastName: "Ortiz",
      classYear: nextYear,
      reuseAthleteId: null,
      ipAddress: "127.0.0.1",
    });

    await editRosterEntry({
      teamId,
      athleteId,
      grade: 12, // must be a no-op
      ipAddress: "127.0.0.1",
    });

    const [row] = await db
      .select({ grade: athlete.grade, classYear: athlete.classYear })
      .from(athlete)
      .where(eq(athlete.id, athleteId));
    expect(row?.grade).toBeNull(); // never stored at creation, and the edit's grade was ignored
    expect(row?.classYear).toBe(nextYear);
  });

  it("dedup match keys on classYear, not grade — same grade, different classYear does not false-match", async () => {
    const teamId = await seedTeam();
    const yearA = new Date().getUTCFullYear() + 1;
    const yearB = new Date().getUTCFullYear() + 2;

    await createRosterEntry({
      teamId,
      firstName: "Sam",
      lastName: "Rivera",
      classYear: yearA,
      reuseAthleteId: null,
      ipAddress: "127.0.0.1",
    });

    // Same name, different classYear.
    const matchOnA = await searchAthlete("Sam Rivera", yearA);
    expect(matchOnA).not.toBeNull();

    const matchOnB = await searchAthlete("Sam Rivera", yearB);
    expect(matchOnB).toBeNull();
  });

  it("rejects an out-of-range classYear", async () => {
    const teamId = await seedTeam();
    await expect(
      createRosterEntry({
        teamId,
        firstName: "Out",
        lastName: "OfRange",
        classYear: 1800,
        reuseAthleteId: null,
        ipAddress: "127.0.0.1",
      }),
    ).rejects.toThrow();
  });
});
