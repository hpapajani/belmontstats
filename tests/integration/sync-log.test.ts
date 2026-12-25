import { beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db/client";
import { game, season, syncRun, team } from "@/schema";
import {
  computeStatus,
  getLastSuccessStart,
  nextCronRun,
  withRunLog,
} from "@/lib/scraper/sync-log";
import { backfillTeam, runIncrementalBackfill } from "@/lib/scraper/maxpreps-backfill";
import type { ExternalScheduleSource } from "@/lib/scraper/types";
import { resetDb } from "../helpers/db";

describe("sync run log", () => {
  beforeEach(async () => {
    await resetDb();
  });

  it("records a successful run with its summary", async () => {
    await withRunLog("maxpreps_schedule", async () => ({ value: 1, summary: "22 teams" }));
    const [row] = await db.select().from(syncRun);
    expect(row?.status).toBe("success");
    expect(row?.summary).toBe("22 teams");
    expect(row?.finishedAt).not.toBeNull();
  });

  it("a failed run records its error and re-throws", async () => {
    await expect(
      withRunLog("athleticnet", async () => {
        throw new Error("boom");
      }),
    ).rejects.toThrow("boom");
    const [row] = await db.select().from(syncRun);
    expect(row?.status).toBe("failed");
    expect(row?.error).toBe("boom");
    expect(await getLastSuccessStart("athleticnet")).toBeNull();
  });

  it("a partial run does not count as the last success", async () => {
    await withRunLog("maxpreps_backfill", async () => ({ value: 1, summary: "x", status: "partial" as const }));
    expect(await getLastSuccessStart("maxpreps_backfill")).toBeNull();
  });
});

describe("source status rules", () => {
  const now = new Date("2026-12-13T12:00:00Z");
  it("not set up wins over everything", () => {
    expect(computeStatus({ staleAfterDays: 3, notSetUpReason: "x" }, { status: "failed" }, null, now)).toBe("not_set_up");
  });
  it("failing when the latest run failed", () => {
    expect(computeStatus({ staleAfterDays: 3, notSetUpReason: null }, { status: "failed" }, now, now)).toBe("failing");
  });
  it("stale when the last success is older than the limit or missing", () => {
    const old = new Date("2026-12-01T00:00:00Z");
    expect(computeStatus({ staleAfterDays: 3, notSetUpReason: null }, { status: "success" }, old, now)).toBe("stale");
    expect(computeStatus({ staleAfterDays: 3, notSetUpReason: null }, null, null, now)).toBe("stale");
  });
  it("manual-only sources are never stale", () => {
    expect(computeStatus({ staleAfterDays: null, notSetUpReason: null }, null, null, now)).toBe("ok");
  });
  it("next cron run comes from the schedule (daily 12:00 UTC)", () => {
    expect(nextCronRun(new Date("2026-12-13T11:00:00Z"), "0 12 * * *")?.toISOString()).toBe("2026-12-13T12:00:00.000Z");
    expect(nextCronRun(new Date("2026-12-13T13:00:00Z"), "0 12 * * *")?.toISOString()).toBe("2026-12-14T12:00:00.000Z");
    expect(nextCronRun(new Date(), "*/5 * * * *")).toBeNull();
  });
});

describe("incremental backfill", () => {
  beforeEach(async () => {
    await resetDb();
  });

  async function seedTeam() {
    const [s] = await db
      .insert(season)
      .values({ label: "Fall 2025", startDate: "2025-09-01", endDate: "2025-11-15", seasonType: "fall" })
      .returning();
    await db.insert(team).values({ sport: "soccer", gender: "boys", seasonId: s!.id });
  }

  const mk = (date: string, opp: string) => ({
    externalSourceId: `id-${opp}`,
    opponent: opp,
    date,
    homeAway: "home" as const,
    teamScore: 1,
    opponentScore: 0,
  });

  it("with a start date, skips games dated before it", async () => {
    await seedTeam();
    const source: ExternalScheduleSource = {
      fetchSchedule: vi.fn().mockResolvedValue([mk("2025-09-10", "Old"), mk("2025-10-10", "New")]),
    };
    const r = await backfillTeam(source, "soccer", "boys", "https://x/25-26/schedule/", "2025-10-01");
    expect(r.inserted).toBe(1);
    expect(r.skippedOlder).toBe(1);
    const rows = await db.select().from(game);
    expect(rows.map((g) => g.opponent)).toEqual(["New"]);
  });

  it("runIncrementalBackfill logs a run; the second run reads the first as its start", async () => {
    await seedTeam();
    const source: ExternalScheduleSource = { fetchSchedule: vi.fn().mockResolvedValue([]) };
    await runIncrementalBackfill(source, 60_000);
    const first = await getLastSuccessStart("maxpreps_backfill");
    expect(first).not.toBeNull();
    await runIncrementalBackfill(source, 60_000);
    const runs = await db.select().from(syncRun);
    expect(runs).toHaveLength(2);
  }, 120_000);
});
