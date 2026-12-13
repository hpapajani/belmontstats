import { beforeEach, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { game, season, team } from "@/schema";
import { syncTeamSchedule } from "@/lib/scraper/sync";
import type { ExternalScheduleSource } from "@/lib/scraper/types";
import { resetDb } from "../helpers/db";

/**
 * T028 — requires a real Postgres DATABASE_URL (TEST-014 fresh DB per
 * test). Uses a fake ExternalScheduleSource rather than the real
 * MaxPreps adapter (see lib/scraper/maxpreps-source.ts KNOWN GAP note) —
 * this test verifies the sync/upsert/alert logic this project owns, not
 * a third party's page markup.
 */
describe("syncTeamSchedule", () => {
  beforeEach(async () => {
    await resetDb();
  });

  it("creates a new game row with a hashed pin for a configured team", async () => {
    const [seasonRow] = await db
      .insert(season)
      .values({
        label: "Test Season",
        startDate: "2020-01-01",
        endDate: "2099-12-31",
        seasonType: "fall",
      })
      .returning();
    await db
      .insert(team)
      .values({ sport: "soccer", gender: "boys", seasonId: seasonRow!.id });

    const fakeSource: ExternalScheduleSource = {
      fetchSchedule: vi.fn().mockResolvedValue([
        {
          externalSourceId: "mp-123",
          opponent: "Rival High",
          date: "2026-09-20",
          homeAway: "home",
        },
      ]),
    };

    await syncTeamSchedule(
      fakeSource,
      "soccer",
      "boys",
      "https://example.com/soccer",
    );

    const rows = await db
      .select()
      .from(game)
      .where(eq(game.externalSourceId, "mp-123"));
    expect(rows).toHaveLength(1);
    expect(rows[0]?.opponent).toBe("Rival High");
    expect(rows[0]?.gameStatus).toBe("scheduled");
    expect(rows[0]?.pinHash).not.toBe("");
  });

  it("updates opponent/date on an existing game without touching its pin or status", async () => {
    const [seasonRow] = await db
      .insert(season)
      .values({
        label: "Test Season",
        startDate: "2020-01-01",
        endDate: "2099-12-31",
        seasonType: "fall",
      })
      .returning();
    const [teamRow] = await db
      .insert(team)
      .values({ sport: "soccer", gender: "boys", seasonId: seasonRow!.id })
      .returning();
    const [existingGame] = await db
      .insert(game)
      .values({
        teamId: teamRow!.id,
        opponent: "Old Opponent",
        date: "2026-09-20",
        homeAway: "home",
        externalSourceId: "mp-456",
        pinHash: "unchanged-hash",
        gameStatus: "stats_submitted",
      })
      .returning();

    const fakeSource: ExternalScheduleSource = {
      fetchSchedule: vi.fn().mockResolvedValue([
        {
          externalSourceId: "mp-456",
          opponent: "New Opponent",
          date: "2026-09-21",
          homeAway: "away",
        },
      ]),
    };

    await syncTeamSchedule(
      fakeSource,
      "soccer",
      "boys",
      "https://example.com/soccer",
    );

    const [updated] = await db
      .select()
      .from(game)
      .where(eq(game.id, existingGame!.id));
    expect(updated?.opponent).toBe("New Opponent");
    expect(updated?.homeAway).toBe("away");
    expect(updated?.pinHash).toBe("unchanged-hash");
    expect(updated?.gameStatus).toBe("stats_submitted");
  });

  it("stores a score and preserves scheduled status for field hockey (unblocked from NO_STAT_ENTRY_SPORTS in V3)", async () => {
    const [seasonRow] = await db
      .insert(season)
      .values({
        label: "Test Season",
        startDate: "2020-01-01",
        endDate: "2099-12-31",
        seasonType: "fall",
      })
      .returning();
    await db.insert(team).values({
      sport: "field_hockey",
      gender: "girls",
      seasonId: seasonRow!.id,
    });

    const fakeSource: ExternalScheduleSource = {
      fetchSchedule: vi.fn().mockResolvedValue([
        {
          externalSourceId: "mp-fh-1",
          opponent: "Rival High",
          date: "2026-09-20",
          homeAway: "home",
          teamScore: 3,
          opponentScore: 1,
        },
      ]),
    };

    await syncTeamSchedule(
      fakeSource,
      "field_hockey",
      "girls",
      "https://example.com/field-hockey",
    );

    const [row] = await db
      .select()
      .from(game)
      .where(eq(game.externalSourceId, "mp-fh-1"));
    expect(row?.teamScore).toBe(3);
    expect(row?.opponentScore).toBe(1);
    expect(row?.gameStatus).toBe("scheduled");
  });

  it("stores a score for a normal crew-entry sport WITHOUT advancing status (crew still expected to submit stats)", async () => {
    const [seasonRow] = await db
      .insert(season)
      .values({
        label: "Test Season",
        startDate: "2020-01-01",
        endDate: "2099-12-31",
        seasonType: "fall",
      })
      .returning();
    await db
      .insert(team)
      .values({ sport: "soccer", gender: "boys", seasonId: seasonRow!.id });

    const fakeSource: ExternalScheduleSource = {
      fetchSchedule: vi.fn().mockResolvedValue([
        {
          externalSourceId: "mp-soc-1",
          opponent: "Rival High",
          date: "2026-09-20",
          homeAway: "home",
          teamScore: 2,
          opponentScore: 0,
        },
      ]),
    };

    await syncTeamSchedule(
      fakeSource,
      "soccer",
      "boys",
      "https://example.com/soccer",
    );

    const [row] = await db
      .select()
      .from(game)
      .where(eq(game.externalSourceId, "mp-soc-1"));
    expect(row?.teamScore).toBe(2);
    expect(row?.opponentScore).toBe(0);
    // Status stays "scheduled" (not final_score_only) — soccer has real
    // per-athlete stat entry, so FR-018's "none is expected" doesn't
    // apply here the way it does for field hockey.
    expect(row?.gameStatus).toBe("scheduled");
  });

  it("alerts on fetch failure without throwing, and writes no game rows", async () => {
    const [seasonRow] = await db
      .insert(season)
      .values({
        label: "Test Season",
        startDate: "2020-01-01",
        endDate: "2099-12-31",
        seasonType: "fall",
      })
      .returning();
    await db
      .insert(team)
      .values({ sport: "soccer", gender: "boys", seasonId: seasonRow!.id });

    const failingSource: ExternalScheduleSource = {
      fetchSchedule: vi
        .fn()
        .mockRejectedValue(new Error("site layout changed")),
    };
    const consoleErrorSpy = vi
      .spyOn(console, "error")
      .mockImplementation(() => {});

    await expect(
      syncTeamSchedule(
        failingSource,
        "soccer",
        "boys",
        "https://example.com/soccer",
      ),
    ).resolves.toBe(0); // syncTeamSchedule returns the count of games it successfully processed

    expect(consoleErrorSpy).toHaveBeenCalledWith(
      expect.stringContaining("scraper_failure"),
    );
    const rows = await db.select().from(game);
    expect(rows).toHaveLength(0);

    consoleErrorSpy.mockRestore();
  });

  it("does nothing when no team exists for the current season", async () => {
    const fakeSource: ExternalScheduleSource = { fetchSchedule: vi.fn() };

    await syncTeamSchedule(
      fakeSource,
      "soccer",
      "boys",
      "https://example.com/soccer",
    );

    expect(fakeSource.fetchSchedule).not.toHaveBeenCalled();
  });

  // T048 (US8 IRON RULE, eng-review Finding 2): a manual "sync now"
  // trigger racing the cron for the same team can make two concurrent
  // upserts see no existing row for the same new externalSourceId, then
  // both attempt to INSERT — one wins, one hits a real unique-constraint
  // violation. The old code wrapped the *entire* per-team game loop in
  // one try/catch, so that one violation would silently drop every
  // other game in whichever run hit it. Per-row isolation means each
  // upsert's failure is independent.
  it("a concurrent-race unique-constraint failure on one game doesn't drop that run's other games", async () => {
    const [seasonRow] = await db
      .insert(season)
      .values({
        label: "Test Season",
        startDate: "2020-01-01",
        endDate: "2099-12-31",
        seasonType: "fall",
      })
      .returning();
    await db
      .insert(team)
      .values({ sport: "soccer", gender: "boys", seasonId: seasonRow!.id });

    const sourceA: ExternalScheduleSource = {
      fetchSchedule: vi.fn().mockResolvedValue([
        {
          externalSourceId: "race-dup",
          opponent: "Racing Opponent",
          date: "2026-09-20",
          homeAway: "home",
        },
        {
          externalSourceId: "call-a-good",
          opponent: "Call A's Own Game",
          date: "2026-09-21",
          homeAway: "home",
        },
      ]),
    };
    const sourceB: ExternalScheduleSource = {
      fetchSchedule: vi.fn().mockResolvedValue([
        {
          externalSourceId: "race-dup",
          opponent: "Racing Opponent",
          date: "2026-09-20",
          homeAway: "home",
        },
        {
          externalSourceId: "call-b-good",
          opponent: "Call B's Own Game",
          date: "2026-09-22",
          homeAway: "home",
        },
      ]),
    };
    const consoleErrorSpy = vi
      .spyOn(console, "error")
      .mockImplementation(() => {});

    await Promise.all([
      syncTeamSchedule(sourceA, "soccer", "boys", "https://example.com/a"),
      syncTeamSchedule(sourceB, "soccer", "boys", "https://example.com/b"),
    ]);

    // Both calls' own unique game must exist despite one of the two
    // calls hitting a real race failure on "race-dup".
    const callAGame = await db
      .select()
      .from(game)
      .where(eq(game.externalSourceId, "call-a-good"));
    const callBGame = await db
      .select()
      .from(game)
      .where(eq(game.externalSourceId, "call-b-good"));
    expect(callAGame).toHaveLength(1);
    expect(callBGame).toHaveLength(1);

    // Exactly one "race-dup" game exists — the race resolved to one
    // winner, not zero (both failed) or two (the unique constraint was
    // bypassed).
    const raceGame = await db
      .select()
      .from(game)
      .where(eq(game.externalSourceId, "race-dup"));
    expect(raceGame).toHaveLength(1);

    consoleErrorSpy.mockRestore();
  });
});
