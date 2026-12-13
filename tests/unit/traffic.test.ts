import { describe, expect, it } from "vitest";

describe("Traffic Analytics & Gate Evaluation Logic", () => {
  it("determines crew vs fan view types based on path and input", () => {
    function resolveViewType(
      path: string,
      explicitType?: "fan" | "crew",
    ): "fan" | "crew" {
      if (explicitType === "crew" || path.startsWith("/entry/")) {
        return "crew";
      }
      return "fan";
    }

    expect(resolveViewType("/entry/12345")).toBe("crew");
    expect(resolveViewType("/box-score/12345")).toBe("fan");
    expect(resolveViewType("/team/abcd")).toBe("fan");
    expect(resolveViewType("/", undefined)).toBe("fan");
    expect(resolveViewType("/", "crew")).toBe("crew");
    expect(resolveViewType("/search?q=soccer", "fan")).toBe("fan");
  });

  it("extracts teamId and gameId from paths accurately", () => {
    function extractEntities(path: string): { teamId: string | null; gameId: string | null } {
      const teamMatch = path.match(
        /^\/team\/([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12})/,
      );
      const gameMatch = path.match(
        /^\/(?:box-score|entry)\/([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12})/,
      );
      return {
        teamId: teamMatch?.[1] ?? null,
        gameId: gameMatch?.[1] ?? null,
      };
    }

    const testTeamUuid = "ce915e61-63c9-44cb-a4c6-0232bb09597f";
    const testGameUuid = "a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d";

    expect(extractEntities(`/team/${testTeamUuid}`)).toEqual({
      teamId: testTeamUuid,
      gameId: null,
    });
    expect(extractEntities(`/box-score/${testGameUuid}`)).toEqual({
      teamId: null,
      gameId: testGameUuid,
    });
    expect(extractEntities(`/entry/${testGameUuid}`)).toEqual({
      teamId: null,
      gameId: testGameUuid,
    });
    expect(extractEntities("/about")).toEqual({ teamId: null, gameId: null });
  });

  it("computes live-update gate progress correctly against 30 unique viewers", () => {
    const THRESHOLD = 30;

    function computeGateMetrics(
      gameStats: { gameId: string; uniqueFanViewers: number }[],
    ) {
      let maxViewers = 0;
      let totalViewers = 0;
      let meetingThreshold = 0;

      const breakdown = gameStats.map((g) => {
        if (g.uniqueFanViewers > maxViewers) {
          maxViewers = g.uniqueFanViewers;
        }
        totalViewers += g.uniqueFanViewers;
        const met = g.uniqueFanViewers >= THRESHOLD;
        if (met) meetingThreshold++;

        return {
          ...g,
          progressPct: Math.min(100, Math.round((g.uniqueFanViewers / THRESHOLD) * 100)),
          metThreshold: met,
        };
      });

      return {
        threshold: THRESHOLD,
        gamesTracked: gameStats.length,
        gamesMeetingThreshold: meetingThreshold,
        maxUniqueViewers: maxViewers,
        averageUniqueViewers:
          gameStats.length > 0 ? Math.round(totalViewers / gameStats.length) : 0,
        gatePassed: meetingThreshold >= 5,
        breakdown,
      };
    }

    const sampleGames = [
      { gameId: "g1", uniqueFanViewers: 15 },
      { gameId: "g2", uniqueFanViewers: 35 },
      { gameId: "g3", uniqueFanViewers: 0 },
    ];

    const result = computeGateMetrics(sampleGames);

    expect(result.threshold).toBe(30);
    expect(result.gamesTracked).toBe(3);
    expect(result.maxUniqueViewers).toBe(35);
    expect(result.averageUniqueViewers).toBe(17);
    expect(result.gamesMeetingThreshold).toBe(1);
    expect(result.gatePassed).toBe(false);

    expect(result.breakdown[0]!.progressPct).toBe(50);
    expect(result.breakdown[0]!.metThreshold).toBe(false);
    expect(result.breakdown[1]!.progressPct).toBe(100);
    expect(result.breakdown[1]!.metThreshold).toBe(true);
    expect(result.breakdown[2]!.progressPct).toBe(0);
  });
});
