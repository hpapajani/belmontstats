import { beforeEach, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { setCachedSummary, getCachedSummary } from "@/lib/ai-search/cache";
import { syncStatsForTeam } from "@/lib/scraper/stat-sync";
import { assertValidPin } from "@/lib/auth/pin";
import { POST as entryPost } from "@/app/api/entry/[gameId]/route";
import { resetDb } from "../helpers/db";
import { seedAthlete, seedGame } from "../helpers/seed";

/** 003-v3-roadmap/search-architecture FR-008: both write paths invalidate the cached fallback summary. */
describe("search cache invalidation", () => {
  beforeEach(async () => {
    await resetDb();
  });

  it("submitting a box score via the entry API invalidates the cache", async () => {
    const { gameId, teamId, pin } = await seedGame({
      sport: "soccer",
      gender: "boys",
      gameStatus: "awaiting_stats",
    });
    const athleteId = await seedAthlete(teamId);
    await setCachedSummary("stale content");

    const request = new NextRequest(`http://localhost/api/entry/${gameId}`, {
      method: "POST",
      body: JSON.stringify({
        pin,
        contributorName: "Coach",
        stats: [{ athleteId, statFields: { goals: 1, assists: 0, shots: 2, saves: 0 } }],
      }),
    });
    const response = await entryPost(request, { params: Promise.resolve({ gameId }) });
    expect(response.status).toBe(200);

    expect(await getCachedSummary()).toBeNull();
    // sanity: assertValidPin still works post-submit (pin itself untouched by this test)
    await expect(assertValidPin(gameId, pin)).resolves.toBeUndefined();
  });

  it("a stat-sync write invalidates the cache", async () => {
    const { teamId } = await seedGame({
      sport: "cross_country",
      gender: "girls",
      gameStatus: "scheduled",
      date: "2026-10-05",
    });
    await seedAthlete(teamId, { firstName: "Known", lastName: "Runner" });
    await setCachedSummary("stale content");

    await syncStatsForTeam(teamId, "cross_country", [
      {
        date: "2026-10-05",
        opponent: "Test Opponent",
        athleteResults: [
          { athleteName: "Known Runner", eventName: "5K", resultValue: 1000 },
        ],
      },
    ]);

    expect(await getCachedSummary()).toBeNull();
  });

  it("a stat-sync run that attaches nothing does not needlessly invalidate", async () => {
    const { teamId } = await seedGame({
      sport: "cross_country",
      gender: "girls",
      gameStatus: "scheduled",
      date: "2026-10-05",
    });
    await setCachedSummary("still fresh");

    // No matching roster athlete -> skippedUnmatchedAthletes, nothing attached.
    await syncStatsForTeam(teamId, "cross_country", [
      {
        date: "2026-10-05",
        opponent: "Test Opponent",
        athleteResults: [
          { athleteName: "Nobody On Roster", eventName: "5K", resultValue: 1000 },
        ],
      },
    ]);

    expect(await getCachedSummary()).toBe("still fresh");
  });
});
