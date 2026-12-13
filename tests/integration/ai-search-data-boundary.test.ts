import { beforeEach, describe, expect, it } from "vitest";
import { buildFallbackSummary } from "@/lib/ai-search/context";
import { executeTool } from "@/lib/ai-search/tools";
import { submitBoxScore } from "@/lib/db/box-score";
import { resetDb } from "../helpers/db";
import { seedAthlete, seedGame } from "../helpers/seed";

/**
 * T052 — neither surface the AI ever sees (the cached fallback summary,
 * nor a tool call's result) may carry pin_hash, admin session data, or
 * ContributionRecord fields (FR-021). Rewritten for the tool-calling
 * architecture (003-v3-roadmap/search-architecture) — previously tested
 * a single buildSearchContext() dump; now there are two surfaces to
 * check, since the full-context dump no longer exists.
 */
describe("AI search data boundary", () => {
  beforeEach(async () => {
    await resetDb();
  });

  it("the fallback season summary excludes PIN/contributor/IP data", async () => {
    const { gameId, teamId, pin } = await seedGame({
      sport: "soccer",
      gender: "girls",
      gameStatus: "awaiting_stats",
    });
    const athleteId = await seedAthlete(teamId, {
      firstName: "Jane",
      lastName: "Doe",
    });
    const contributorName = "Very Unique Contributor Name";
    const ipAddress = "203.0.113.77";
    await submitBoxScore({
      gameId,
      contributorName,
      stats: [
        { athleteId, statFields: { goals: 2, assists: 1, shots: 4, saves: 0 } },
      ],
      ipAddress,
    });

    const summary = await buildFallbackSummary();

    expect(summary).not.toContain(pin);
    expect(summary).not.toContain(contributorName);
    expect(summary).not.toContain(ipAddress);
    expect(summary.toLowerCase()).not.toContain("pin_hash");
    expect(summary.toLowerCase()).not.toContain("admin_session");
  });

  it("a getAthleteStats tool result excludes PIN/contributor/IP data while surfacing real stats", async () => {
    const { gameId, teamId, pin } = await seedGame({
      sport: "soccer",
      gender: "girls",
      gameStatus: "awaiting_stats",
    });
    const athleteId = await seedAthlete(teamId, {
      firstName: "Jane",
      lastName: "Doe",
    });
    const contributorName = "Very Unique Contributor Name";
    const ipAddress = "203.0.113.77";
    await submitBoxScore({
      gameId,
      contributorName,
      stats: [
        { athleteId, statFields: { goals: 2, assists: 1, shots: 4, saves: 0 } },
      ],
      ipAddress,
    });

    const result = await executeTool("getAthleteStats", { name: "Jane Doe" });
    const serialized = JSON.stringify(result);

    expect(serialized).not.toContain(pin);
    expect(serialized).not.toContain(contributorName);
    expect(serialized).not.toContain(ipAddress);
    expect(serialized.toLowerCase()).not.toContain("pin_hash");
    expect(serialized.toLowerCase()).not.toContain("admin_session");

    // Sanity check: this isn't a false pass from an empty/broken result.
    expect(serialized).toContain("Jane");
    expect(serialized).toContain("goals");
  });
});
