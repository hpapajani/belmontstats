import { beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db/client";
import { game } from "@/schema";
import { eq } from "drizzle-orm";
import { getAdminAttentionCounts } from "@/lib/db/admin-attention";
import { todayIso } from "@/lib/game/effective-status";
import { startRun, finishRun } from "@/lib/scraper/sync-log";
import { resetDb } from "../helpers/db";
import { seedGame } from "../helpers/seed";

describe("getAdminAttentionCounts", () => {
  beforeEach(async () => {
    await resetDb();
  });

  it("is all zero for an empty database except stale schedule sync (never ran)", async () => {
    const c = await getAdminAttentionCounts();
    expect(c.gamesToday).toBe(0);
    expect(c.namesNeedingReview).toBe(0);
    expect(c.teamsWithoutRosters).toBe(0);
    // The schedule source has never succeeded, so it counts as stale. Athletic.net is not set up, so it never counts.
    expect(c.failingSyncs).toBe(1);
  });

  it("counts a game dated today (school time zone) and teams with no roster", async () => {
    const { gameId } = await seedGame({ sport: "soccer", gender: "boys", date: todayIso() });
    await seedGame({ sport: "soccer", gender: "girls", date: "2020-01-01" });
    const c = await getAdminAttentionCounts();
    expect(c.gamesToday).toBe(1);
    // A soft-deleted game stops counting.
    await db.update(game).set({ deletedAt: new Date() }).where(eq(game.id, gameId));
    expect((await getAdminAttentionCounts()).gamesToday).toBe(0);
  });

  it("a recent successful schedule sync clears the sync badge; a failed one brings it back", async () => {
    const ok = await startRun("maxpreps_schedule");
    await finishRun(ok, { status: "success", summary: "x" });
    expect((await getAdminAttentionCounts()).failingSyncs).toBe(0);
    const bad = await startRun("maxpreps_schedule");
    await finishRun(bad, { status: "failed", error: "boom" });
    expect((await getAdminAttentionCounts()).failingSyncs).toBe(1);
  });
});
