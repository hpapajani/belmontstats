import { beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db/client";
import { athlete, rosterEntry, season, team } from "@/schema";
import {
  createRosterEntry,
  editRosterEntry,
  getTeamRosterForAdmin,
  removeRosterEntry,
} from "@/lib/db/roster-admin";
import { getTeamSchedule } from "@/lib/db/public-reads";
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

/** T018 (US2): adding an athlete via the admin screen makes them appear on the team's public roster page. */
describe("roster-admin -> public roster page", () => {
  beforeEach(async () => {
    await resetDb();
  });

  it("makes a newly-created athlete appear on getTeamSchedule's roster", async () => {
    const teamId = await seedTeam();

    const { athleteId } = await createRosterEntry({
      teamId,
      firstName: "Sarah",
      lastName: "Chen",
      classYear: new Date().getUTCFullYear() + 2,
      reuseAthleteId: null,
      ipAddress: "127.0.0.1",
    });

    const data = await getTeamSchedule(teamId);
    expect(data?.roster).toEqual([
      {
        id: athleteId,
        firstName: "Sarah",
        lastName: "Chen",
        jerseyNumber: null,
      },
    ]);
  });

  it("removes an athlete from the public roster after removeRosterEntry", async () => {
    const teamId = await seedTeam();
    const { athleteId } = await createRosterEntry({
      teamId,
      firstName: "Jordan",
      lastName: "Lee",
      classYear: new Date().getUTCFullYear() + 2,
      reuseAthleteId: null,
      ipAddress: "127.0.0.1",
    });

    await removeRosterEntry({ teamId, athleteId, ipAddress: "127.0.0.1" });

    const data = await getTeamSchedule(teamId);
    expect(data?.roster).toEqual([]);
  });

  it("edit updates a legacy (pre-class-year, not-yet-migrated) athlete's grade seen on future reads (FR-003's fallback case)", async () => {
    const teamId = await seedTeam();
    // classYear is required going forward (createRosterEntry no longer
    // accepts a raw grade at all), so a "no classYear yet" athlete — the
    // only case editRosterEntry still lets a raw grade edit take effect —
    // has to be constructed directly, simulating data that predates this
    // feature rather than something the app can create today.
    const [athleteRow] = await db
      .insert(athlete)
      .values({
        firstName: "Jamie",
        lastName: "Fox",
        grade: 9,
        classYear: null,
      })
      .returning();
    const athleteId = athleteRow!.id;
    await db.insert(rosterEntry).values({ athleteId, teamId });

    await editRosterEntry({
      teamId,
      athleteId,
      grade: 10,
      jerseyNumber: 7,
      ipAddress: "127.0.0.1",
    });

    const roster = await getTeamRosterForAdmin(teamId);
    expect(roster[0]?.grade).toBe(10);
    expect(roster[0]?.jerseyNumber).toBe(7);
  });

  it("edit updates an athlete's first/last name, visible on the public roster too", async () => {
    const teamId = await seedTeam();
    const { athleteId } = await createRosterEntry({
      teamId,
      firstName: "Iggy",
      lastName: "Mattoras",
      classYear: new Date().getUTCFullYear() + 2,
      reuseAthleteId: null,
      ipAddress: "127.0.0.1",
    });

    await editRosterEntry({
      teamId,
      athleteId,
      firstName: "Iggy",
      lastName: "Matorras",
      ipAddress: "127.0.0.1",
    });

    const adminRoster = await getTeamRosterForAdmin(teamId);
    expect(adminRoster[0]).toMatchObject({
      firstName: "Iggy",
      lastName: "Matorras",
    });

    const publicData = await getTeamSchedule(teamId);
    expect(publicData?.roster[0]).toMatchObject({
      firstName: "Iggy",
      lastName: "Matorras",
    });
  });
});
