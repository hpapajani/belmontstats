import { beforeEach, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import { db } from "@/lib/db/client";
import {
  athlete,
  athleteNickname,
  gameEvent,
  gameStatInvasion,
  gameStatTrackField,
  mergeLog,
  rosterEntry,
} from "@/schema";
import { mergeAthletes, previewMerge, undoMerge, type MergeResolution } from "@/lib/db/athlete-merge";
import { InvalidMergeError, MergeConflictsUnresolvedError, UndoBlockedError } from "@/lib/errors";
import { resetDb } from "../helpers/db";
import { seedAthlete, seedGame } from "../helpers/seed";

// A merge runs ~40 queries over the network to the hosted test database, so allow more than the default 5 s.
vi.setConfig({ testTimeout: 120_000, hookTimeout: 120_000 });

/**
 * Merge tests. Setup used by most tests (a tiny "school"):
 *   - Maya (survivor) and Maia (loser) are the same person entered twice
 *   - game 1: only Maya has stats           -> no conflict
 *   - game 2: only Maia has stats           -> simply moves to Maya
 *   - game 3: BOTH have stats (conflict)    -> the admin must choose
 */
async function setup() {
  const g1 = await seedGame({ sport: "soccer", gender: "girls", opponent: "Newton", date: "2026-10-01" });
  const survivorId = await seedAthlete(g1.teamId, { firstName: "Maya", lastName: "Chen" });
  const loserId = await seedAthlete(g1.teamId, { firstName: "Maia", lastName: "Chen" });
  const g2 = await seedGame({ sport: "soccer", gender: "girls", teamId: g1.teamId, opponent: "Brookline", date: "2026-10-05" });
  const g3 = await seedGame({ sport: "soccer", gender: "girls", teamId: g1.teamId, opponent: "Waltham", date: "2026-10-09" });
  await db.insert(gameStatInvasion).values([
    { gameId: g1.gameId, athleteId: survivorId, goals: 1, assists: 0, shots: 3, saves: 0 },
    { gameId: g2.gameId, athleteId: loserId, goals: 2, assists: 1, shots: 4, saves: 0 },
    { gameId: g3.gameId, athleteId: survivorId, goals: 2, assists: 1, shots: 5, saves: 0 },
    { gameId: g3.gameId, athleteId: loserId, goals: 1, assists: 0, shots: 2, saves: 0 },
  ]);
  return { teamId: g1.teamId, survivorId, loserId, g1: g1.gameId, g2: g2.gameId, g3: g3.gameId };
}

const resolution = (gameId: string, choice: MergeResolution["choice"], values?: Record<string, number>): MergeResolution => ({
  table: "game_stat_invasion",
  key: gameId,
  choice,
  values,
});

async function statsFor(athleteId: string) {
  return db.select().from(gameStatInvasion).where(eq(gameStatInvasion.athleteId, athleteId));
}

describe("previewMerge", () => {
  beforeEach(resetDb);

  it("lists the games where both athletes have stats, with both sets of numbers", async () => {
    const s = await setup();
    const preview = await previewMerge(s.survivorId, s.loserId);
    expect(preview.conflicts).toHaveLength(1);
    expect(preview.conflicts[0]!.gameId).toBe(s.g3);
    expect(preview.conflicts[0]!.gameLabel).toBe("2026-10-09 vs Waltham");
    expect(preview.conflicts[0]!.survivorValues).toMatchObject({ goals: 2 });
    expect(preview.conflicts[0]!.loserValues).toMatchObject({ goals: 1 });
    expect(preview.survivor.statRows).toBe(2);
    expect(preview.loser.statRows).toBe(2);
  });

  it("rejects the same athlete twice", async () => {
    const s = await setup();
    await expect(previewMerge(s.survivorId, s.survivorId)).rejects.toBeInstanceOf(InvalidMergeError);
  });
});

describe("mergeAthletes", () => {
  beforeEach(resetDb);

  it("refuses to merge until every conflicting game has a choice, and changes nothing", async () => {
    const s = await setup();
    await expect(
      mergeAthletes({ survivorId: s.survivorId, loserId: s.loserId, resolutions: [], ipAddress: "1.1.1.1" }),
    ).rejects.toBeInstanceOf(MergeConflictsUnresolvedError);
    const [stillThere] = await db.select().from(athlete).where(eq(athlete.id, s.loserId));
    expect(stillThere).toBeDefined();
    expect(await statsFor(s.loserId)).toHaveLength(2);
  });

  it("moves stats, roster spot, taps and nicknames to the survivor and deletes the loser", async () => {
    const s = await setup();
    await db.insert(gameEvent).values({ id: crypto.randomUUID(), gameId: s.g2, athleteId: s.loserId, type: "goal", contributorName: "t", occurredAt: new Date() });
    await db.insert(athleteNickname).values([
      { athleteId: s.survivorId, nickname: "Mi", position: 0 },
      { athleteId: s.loserId, nickname: "mi", position: 0 }, // same word, different case: dropped
      { athleteId: s.loserId, nickname: "The Wall", position: 1 },
    ]);
    await mergeAthletes({ survivorId: s.survivorId, loserId: s.loserId, resolutions: [resolution(s.g3, "survivor")], ipAddress: "1.1.1.1" });

    expect(await db.select().from(athlete).where(eq(athlete.id, s.loserId))).toHaveLength(0);
    expect(await statsFor(s.loserId)).toHaveLength(0);
    expect(await statsFor(s.survivorId)).toHaveLength(3); // games 1, 2 and 3
    // Both were on the same team, so there is still exactly ONE roster spot, and it is Maya's.
    expect(await db.select().from(rosterEntry).where(eq(rosterEntry.teamId, s.teamId))).toHaveLength(1);
    expect((await db.select().from(gameEvent))[0]!.athleteId).toBe(s.survivorId);
    const nicks = await db.select().from(athleteNickname).where(eq(athleteNickname.athleteId, s.survivorId));
    expect(nicks.map((n) => n.nickname).sort()).toEqual(["Mi", "The Wall"]);
    expect(await db.select().from(mergeLog)).toHaveLength(1);
  });

  it.each([
    ["survivor", undefined, { goals: 2, assists: 1, shots: 5 }],
    ["loser", undefined, { goals: 1, assists: 0, shots: 2 }],
    ["sum", undefined, { goals: 3, assists: 1, shots: 7 }],
    ["manual", { goals: 9, assists: 8, shots: 7, saves: 0 }, { goals: 9, assists: 8, shots: 7 }],
  ] as const)("conflict choice '%s' gives the right numbers", async (choice, values, expected) => {
    const s = await setup();
    await mergeAthletes({
      survivorId: s.survivorId,
      loserId: s.loserId,
      resolutions: [resolution(s.g3, choice, values as Record<string, number> | undefined)],
      ipAddress: "1.1.1.1",
    });
    const row = (await statsFor(s.survivorId)).find((r) => r.gameId === s.g3)!;
    expect(row).toMatchObject(expected);
  });

  it("rejects 'sum' for track times and rolls everything back", async () => {
    const s = await setup();
    await db.insert(gameStatTrackField).values([
      { gameId: s.g1, athleteId: s.survivorId, eventName: "Mile", resultType: "time", resultValue: 342.1, place: 3 },
      { gameId: s.g1, athleteId: s.loserId, eventName: "Mile", resultType: "time", resultValue: 344.8, place: 4 },
    ]);
    const preview = await previewMerge(s.survivorId, s.loserId);
    const track = preview.conflicts.find((c) => c.table === "game_stat_track_field")!;
    await expect(
      mergeAthletes({
        survivorId: s.survivorId,
        loserId: s.loserId,
        resolutions: [resolution(s.g3, "survivor"), { table: track.table, key: track.key, choice: "sum" }],
        ipAddress: "1.1.1.1",
      }),
    ).rejects.toBeInstanceOf(InvalidMergeError);
    // Nothing moved: the loser still exists with both of their stat rows.
    expect(await statsFor(s.loserId)).toHaveLength(2);
    expect(await db.select().from(mergeLog)).toHaveLength(0);
  });

  it("hidden wins: if the removed athlete was hidden, the kept one becomes hidden", async () => {
    const s = await setup();
    await db.update(athlete).set({ isHidden: true }).where(eq(athlete.id, s.loserId));
    await mergeAthletes({ survivorId: s.survivorId, loserId: s.loserId, resolutions: [resolution(s.g3, "survivor")], ipAddress: "1.1.1.1" });
    expect((await db.select().from(athlete).where(eq(athlete.id, s.survivorId)))[0]!.isHidden).toBe(true);
  });
});

describe("undoMerge", () => {
  beforeEach(resetDb);

  it("restores both athletes and all of their rows exactly", async () => {
    const s = await setup();
    const survivorBefore = await statsFor(s.survivorId);
    const loserBefore = await statsFor(s.loserId);
    const { mergeId } = await mergeAthletes({ survivorId: s.survivorId, loserId: s.loserId, resolutions: [resolution(s.g3, "sum")], ipAddress: "1.1.1.1" });

    await undoMerge(mergeId, "1.1.1.1");

    const sort = <T extends { gameId: string }>(rows: T[]) => [...rows].sort((a, b) => a.gameId.localeCompare(b.gameId));
    expect(sort(await statsFor(s.survivorId))).toEqual(sort(survivorBefore));
    expect(sort(await statsFor(s.loserId))).toEqual(sort(loserBefore));
    expect(await db.select().from(athlete).where(eq(athlete.id, s.loserId))).toHaveLength(1);
    expect(await db.select().from(rosterEntry).where(eq(rosterEntry.teamId, s.teamId))).toHaveLength(2);
    expect((await db.select().from(mergeLog))[0]!.undoneAt).not.toBeNull();
  });

  it("cannot be undone twice", async () => {
    const s = await setup();
    const { mergeId } = await mergeAthletes({ survivorId: s.survivorId, loserId: s.loserId, resolutions: [resolution(s.g3, "survivor")], ipAddress: "1.1.1.1" });
    await undoMerge(mergeId, "1.1.1.1");
    await expect(undoMerge(mergeId, "1.1.1.1")).rejects.toBeInstanceOf(UndoBlockedError);
  });

  it("is blocked if the kept athlete's stats were edited after the merge", async () => {
    const s = await setup();
    const { mergeId } = await mergeAthletes({ survivorId: s.survivorId, loserId: s.loserId, resolutions: [resolution(s.g3, "survivor")], ipAddress: "1.1.1.1" });
    await db.update(gameStatInvasion).set({ goals: 99 }).where(eq(gameStatInvasion.gameId, s.g3));
    await expect(undoMerge(mergeId, "1.1.1.1")).rejects.toBeInstanceOf(UndoBlockedError);
    // Still merged: the loser is still gone.
    expect(await db.select().from(athlete).where(eq(athlete.id, s.loserId))).toHaveLength(0);
  });
});
