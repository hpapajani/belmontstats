import { beforeEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { db } from "@/lib/db/client";
import {
  athlete,
  game,
  gamePendingResult,
  rosterEntry,
  season,
  team,
} from "@/schema";
import { addAllLooksFine, listPendingAthletes } from "@/lib/db/backfill-review";
import { resetDb } from "../helpers/db";
import { seedAthlete } from "../helpers/seed";

/**
 * T039 — contracts/backfill-add-all.md: partial failure, one group fails,
 * others succeed. Also covers the live 2026-09-22 duplicate-Athlete bug fix:
 * resolving a "looks fine" pending group for an older/pending team must
 * *reuse* the matching current-roster athlete, never create a second
 * Athlete row for the same real person.
 */
describe("addAllLooksFine", () => {
  beforeEach(async () => {
    await resetDb();
  });

  async function seedTeam(seasonLabel: string, startDate: string) {
    const [seasonRow] = await db
      .insert(season)
      .values({
        label: seasonLabel,
        startDate,
        endDate: "2099-12-31",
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

  async function seedGameForTeam(teamId: string): Promise<string> {
    const [gameRow] = await db
      .insert(game)
      .values({
        teamId,
        opponent: "Test Opponent",
        date: "2026-09-20",
        homeAway: "home",
        pinHash: "x",
      })
      .returning();
    return gameRow!.id;
  }

  it("reuses the matched current-roster athlete instead of duplicating them, isolating one bad group's failure from the rest", async () => {
    // Older/pending team — the historical backfill's own team, no roster yet.
    const pendingTeamId = await seedTeam("Fall 2025", "2025-09-01");
    const pendingGameId = await seedGameForTeam(pendingTeamId);
    // Current team — most recently started season, what findConfidentMatch matches against.
    const currentTeamId = await seedTeam("Fall 2026", "2026-09-01");

    const nextYear = new Date().getUTCFullYear() + 1;

    // Priya: an unambiguous current-roster match — should REUSE her existing
    // athleteId, not create a second Athlete row for her.
    const priyaAthleteId = await seedAthlete(currentTeamId, {
      firstName: "Priya",
      lastName: "Sharma",
    });
    await db
      .update(athlete)
      .set({ classYear: nextYear })
      .where(eq(athlete.id, priyaAthleteId));
    await db.insert(gamePendingResult).values({
      gameId: pendingGameId,
      teamId: pendingTeamId,
      athleteName: "Priya Sharma",
      eventName: "5000 Meter Run",
      resultValue: 1050,
      resultType: "time",
      place: 3,
    });

    // Jordan: also an unambiguous match, but already has a RosterEntry on
    // the pending team too (simulates a real data-consistency edge case) —
    // reusing his athleteId hits a genuine roster_entry PK conflict on
    // insert, giving this test a real, isolated per-athlete failure.
    const jordanAthleteId = await seedAthlete(currentTeamId, {
      firstName: "Jordan",
      lastName: "Lee",
    });
    await db
      .update(athlete)
      .set({ classYear: nextYear })
      .where(eq(athlete.id, jordanAthleteId));
    await db
      .insert(rosterEntry)
      .values({ athleteId: jordanAthleteId, teamId: pendingTeamId });
    await db.insert(gamePendingResult).values({
      gameId: pendingGameId,
      teamId: pendingTeamId,
      athleteName: "Jordan Lee",
      eventName: "5000 Meter Run",
      resultValue: 1100,
      resultType: "time",
      place: 5,
    });

    const groups = await listPendingAthletes();
    expect(groups.find((g) => g.athleteName === "Priya Sharma")).toMatchObject({
      confidence: "looksFine",
      inferredAthleteId: priyaAthleteId,
    });
    expect(groups.find((g) => g.athleteName === "Jordan Lee")).toMatchObject({
      confidence: "looksFine",
      inferredAthleteId: jordanAthleteId,
    });

    const results = await addAllLooksFine(pendingTeamId, "127.0.0.1");
    expect(results).toHaveLength(2);

    const priyaResult = results.find((r) => r.athleteName === "Priya Sharma");
    expect(priyaResult).toMatchObject({
      status: "added",
      athleteId: priyaAthleteId,
    });

    const jordanResult = results.find((r) => r.athleteName === "Jordan Lee");
    expect(jordanResult?.status).toBe("failed");
    expect(jordanResult?.reason).toBeTruthy();

    // Priya's pending queue is cleared (resolved); Jordan's remains (never resolved).
    const remaining = await listPendingAthletes();
    expect(remaining.map((g) => g.athleteName)).toEqual(["Jordan Lee"]);

    // Exactly one "Priya Sharma" Athlete row exists — reused, not duplicated.
    const priyaRows = await db
      .select()
      .from(athlete)
      .where(eq(athlete.firstName, "Priya"));
    expect(priyaRows).toHaveLength(1);

    // She now has a RosterEntry on both teams — the same real person, two sports/seasons.
    const priyaRosterRows = await db
      .select()
      .from(rosterEntry)
      .where(eq(rosterEntry.athleteId, priyaAthleteId));
    expect(priyaRosterRows.map((r) => r.teamId).sort()).toEqual(
      [currentTeamId, pendingTeamId].sort(),
    );
  });
});
