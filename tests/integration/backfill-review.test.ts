import { beforeEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { db } from "@/lib/db/client";
import {
  athlete,
  gameStatCrossCountry,
  gamePendingResult,
  rosterEntry,
} from "@/schema";
import {
  listPendingAthletes,
  resolvePendingAthlete,
} from "@/lib/db/backfill-review";
import { resetDb } from "../helpers/db";
import { seedGame } from "../helpers/seed";

/**
 * Gate 4 finding (2026-09-14): the 2025-26 historical teams a Athletic.net
 * backfill attaches results to have no roster, so every reported name is
 * unmatched. Covers the admin review flow that resolves those names
 * (schema/pending-result.ts, lib/db/backfill-review.ts).
 */
describe("backfill-review", () => {
  beforeEach(async () => {
    await resetDb();
  });

  async function seedPending(overrides?: {
    athleteName?: string;
    eventName?: string;
  }) {
    const { gameId, teamId } = await seedGame({
      sport: "cross_country",
      gender: "boys",
    });
    await db.insert(gamePendingResult).values({
      gameId,
      teamId,
      athleteName: overrides?.athleteName ?? "New Runner",
      eventName: overrides?.eventName ?? "5000 Meter Run",
      resultValue: 1050,
      resultType: "time",
      place: 3,
    });
    return { gameId, teamId };
  }

  it("groups pending results by (team, athlete name)", async () => {
    const { teamId } = await seedPending();
    // A second result for the same athlete, different event/game.
    const { gameId: gameId2 } = await seedGame({
      sport: "cross_country",
      gender: "boys",
      teamId,
      date: "2025-09-20",
    });
    await db.insert(gamePendingResult).values({
      gameId: gameId2,
      teamId,
      athleteName: "New Runner",
      eventName: "5000 Meter Run",
      resultValue: 1040,
      resultType: "time",
      place: 2,
    });

    const groups = await listPendingAthletes();
    expect(groups).toHaveLength(1);
    expect(groups[0]).toMatchObject({
      athleteName: "New Runner",
      resultCount: 2,
      sport: "cross_country",
      gender: "boys",
    });
  });

  it("'create' makes a real Athlete + RosterEntry and attaches every pending result, then clears the queue", async () => {
    const { gameId, teamId } = await seedPending();

    const result = await resolvePendingAthlete({
      teamId,
      athleteName: "New Runner",
      action: "create",
      classYear: new Date().getUTCFullYear() + 1,
      ipAddress: "127.0.0.1",
    });
    expect(result.athleteId).toBeTruthy();

    const [athleteRow] = await db
      .select()
      .from(athlete)
      .where(eq(athlete.id, result.athleteId!));
    expect(athleteRow?.firstName).toBe("New");
    expect(athleteRow?.lastName).toBe("Runner");
    expect(athleteRow?.grade).toBeNull(); // never stored directly — classYear is the only source of truth

    const rosterRows = await db
      .select()
      .from(rosterEntry)
      .where(eq(rosterEntry.athleteId, result.athleteId!));
    expect(rosterRows).toHaveLength(1);
    expect(rosterRows[0]?.teamId).toBe(teamId);

    const statRows = await db
      .select()
      .from(gameStatCrossCountry)
      .where(eq(gameStatCrossCountry.gameId, gameId));
    expect(statRows).toHaveLength(1);
    expect(statRows[0]?.athleteId).toBe(result.athleteId);
    expect(statRows[0]?.timeSeconds).toBe(1050);

    const remainingPending = await listPendingAthletes();
    expect(remainingPending).toHaveLength(0);
  });

  it("'create' with a classYear stores it on the new athlete (003-v3-roadmap/class-year-alumni-model FR-007)", async () => {
    const { teamId } = await seedPending();
    const nextYear = new Date().getUTCFullYear() + 1;

    const result = await resolvePendingAthlete({
      teamId,
      athleteName: "New Runner",
      action: "create",
      classYear: nextYear,
      ipAddress: "127.0.0.1",
    });

    const [athleteRow] = await db
      .select()
      .from(athlete)
      .where(eq(athlete.id, result.athleteId!));
    expect(athleteRow?.classYear).toBe(nextYear);
  });

  it("'ignore' deletes the pending rows without creating an athlete", async () => {
    await seedPending();

    const result = await resolvePendingAthlete({
      teamId: (await listPendingAthletes())[0]!.teamId,
      athleteName: "New Runner",
      action: "ignore",
      ipAddress: "127.0.0.1",
    });
    expect(result.athleteId).toBeNull();

    const remaining = await listPendingAthletes();
    expect(remaining).toHaveLength(0);
    const athletes = await db.select().from(athlete);
    expect(athletes).toHaveLength(0);
  });

  it("throws for a (team, name) pair with nothing pending", async () => {
    await expect(
      resolvePendingAthlete({
        teamId: "00000000-0000-0000-0000-000000000000",
        athleteName: "Nobody",
        action: "ignore",
        ipAddress: "127.0.0.1",
      }),
    ).rejects.toThrow();
  });
});
