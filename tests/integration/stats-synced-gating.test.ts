import { beforeEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { game } from "@/schema";
import { executeTool } from "@/lib/ai-search/tools";
import { getBoxScoreMeta } from "@/lib/db/box-score-read";
import { syncStatsForTeam } from "@/lib/scraper/stat-sync";
import { resetDb } from "../helpers/db";
import { seedAthlete, seedGame } from "../helpers/seed";

/**
 * T047 (US8, contracts/stat-sync.md's 3-call-site list): a `stats_synced`
 * game is treated as "has stats," same as `stats_submitted`/`corrected`.
 * Rewritten for the tool-calling architecture (003-v3-roadmap/search-
 * architecture) — previously asserted against buildSearchContext()'s full
 * dump; now asserts against the getAthleteStats tool result, the
 * equivalent surface under the new design. `lib/db/box-score-read.ts`'s
 * status computation is covered directly by the second test below.
 */
describe("stats_synced gating", () => {
  beforeEach(async () => {
    await resetDb();
  });

  it("getAthleteStats surfaces a stats_synced game's results", async () => {
    const { gameId, teamId } = await seedGame({
      sport: "cross_country",
      gender: "girls",
      gameStatus: "scheduled",
      date: "2026-09-20",
    });
    await seedAthlete(teamId, { firstName: "Jane", lastName: "Doe" });

    await syncStatsForTeam(teamId, "cross_country", [
      {
        date: "2026-09-20",
        opponent: "Test Opponent",
        athleteResults: [
          {
            athleteName: "Jane Doe",
            eventName: "100m Freestyle",
            resultValue: 58.2,
            resultType: "time",
          },
        ],
      },
    ]);

    const [updatedGame] = await db.select().from(game).where(eq(game.id, gameId));
    expect(updatedGame?.gameStatus).toBe("stats_synced");

    const result = await executeTool("getAthleteStats", { name: "Jane Doe" });
    const serialized = JSON.stringify(result);
    expect(serialized).toContain("Jane");
    expect(serialized).toContain("100m Freestyle");
  });

  it("getBoxScoreMeta reports stats_synced (not scheduled/no_data_available) after a sync attaches results", async () => {
    const { gameId, teamId } = await seedGame({
      sport: "cross_country",
      gender: "boys",
      gameStatus: "scheduled",
      date: "2026-10-01",
    });
    await seedAthlete(teamId, { firstName: "Known", lastName: "Runner" });

    await syncStatsForTeam(teamId, "cross_country", [
      {
        date: "2026-10-01",
        opponent: "Test Opponent",
        athleteResults: [
          { athleteName: "Known Runner", eventName: "5K", resultValue: 1020 },
        ],
      },
    ]);

    const meta = await getBoxScoreMeta(gameId);
    expect(meta?.status).toBe("stats_synced");
  });
});
