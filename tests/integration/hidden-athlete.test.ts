import { beforeEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { athlete, gameStatInvasion } from "@/schema";
import { searchAthletesAndGames } from "@/lib/db/search";
import { getTeamSchedule } from "@/lib/db/public-reads";
import { getAlumniBySport } from "@/lib/db/alumni";
import { getBoxScoreStats } from "@/lib/db/box-score-read";
import { getAthleteSeasonRollup } from "@/lib/rollup";
import { getAthleteStats } from "@/lib/ai-search/tools";
import { editRosterEntry } from "@/lib/db/roster-admin";
import { resetDb } from "../helpers/db";
import { seedAthlete, seedGame } from "../helpers/seed";

/**
 * Legal audit T1.5/T1.6: once an athlete is hidden, their name must not come
 * out of ANY public read path, but their stats must still count.
 */
describe("hidden athletes", () => {
  const SECRET = "Zyxwvut"; // an unusual last name, so a text search for it is unambiguous
  let teamId: string;
  let gameId: string;
  let hiddenId: string;
  let shownId: string;

  beforeEach(async () => {
    await resetDb();
    const g = await seedGame({ sport: "soccer", gender: "girls", gameStatus: "stats_submitted" });
    teamId = g.teamId;
    gameId = g.gameId;
    hiddenId = await seedAthlete(teamId, { firstName: "Hidden", lastName: SECRET });
    shownId = await seedAthlete(teamId, { firstName: "Shown", lastName: "Visible" });
    for (const id of [hiddenId, shownId]) {
      await db.insert(gameStatInvasion).values({ gameId, athleteId: id, goals: 2, assists: 0, shots: 3, saves: 0 });
    }
    await db.update(athlete).set({ isHidden: true, classYear: 2020 }).where(eq(athlete.id, hiddenId));
  });

  it("is absent from search, the roster, alumni, the profile and the AI lookup", async () => {
    const search = await searchAthletesAndGames(SECRET);
    expect(JSON.stringify(search)).not.toContain(SECRET);

    const schedule = await getTeamSchedule(teamId);
    expect(JSON.stringify(schedule!.roster)).not.toContain(SECRET);
    expect(schedule!.roster.map((r) => r.id)).toEqual([shownId]);

    const alumni = await getAlumniBySport();
    expect(JSON.stringify([...alumni.values()])).not.toContain(SECRET);

    expect(await getAthleteSeasonRollup(hiddenId)).toBeNull();
    expect(JSON.stringify(await getAthleteStats(SECRET))).not.toContain(SECRET);
  });

  it("keeps the stats in the box score but masks the name", async () => {
    const stats = await getBoxScoreStats("invasion", gameId);
    expect(JSON.stringify(stats)).not.toContain(SECRET);
    expect(stats.rows).toHaveLength(2); // totals still add up
    const names = (stats.rows as { firstName: string; lastName: string }[]).map((r) => `${r.firstName} ${r.lastName}`);
    expect(names).toContain("Athlete 1");
    expect(names).toContain("Shown Visible");
  });

  it("can be hidden and un-hidden by an admin edit", async () => {
    await editRosterEntry({ teamId, athleteId: shownId, isHidden: true, ipAddress: "203.0.113.1" });
    expect(await getAthleteSeasonRollup(shownId)).toBeNull();
    await editRosterEntry({ teamId, athleteId: shownId, isHidden: false, ipAddress: "203.0.113.1" });
    expect(await getAthleteSeasonRollup(shownId)).not.toBeNull();
  });
});
