import { beforeEach, describe, expect, it } from "vitest";
import { getEntryPageData } from "@/lib/db/entry-page-data";
import { resetDb } from "../helpers/db";
import { seedGame } from "../helpers/seed";

/**
 * T050 (US8, FR-031/FR-047): /entry/[gameId] returns null (→ 404) for a
 * no_data_available game on one of the 4 auto-synced sports; a
 * stats_synced game on the same sport IS eligible (the correction path).
 */
describe("getEntryPageData — FR-047 eligibility", () => {
  beforeEach(async () => {
    await resetDb();
  });

  it("returns null for a past-date, never-synced auto-synced game", async () => {
    const { gameId } = await seedGame({
      sport: "cross_country",
      gender: "girls",
      gameStatus: "scheduled",
      date: "2020-01-01",
    });

    const data = await getEntryPageData(gameId);
    expect(data).toBeNull();
  });

  it("returns null for a future-date, not-yet-synced auto-synced game (never a from-scratch entry)", async () => {
    const { gameId } = await seedGame({
      sport: "cross_country",
      gender: "boys",
      gameStatus: "scheduled",
      date: "2099-01-01",
    });

    const data = await getEntryPageData(gameId);
    expect(data).toBeNull();
  });

  it("returns data for a stats_synced game on an auto-synced sport (FR-047 correction path)", async () => {
    const { gameId } = await seedGame({
      sport: "track",
      gender: "girls",
      gameStatus: "stats_synced",
    });

    const data = await getEntryPageData(gameId);
    expect(data).not.toBeNull();
  });

  it("still returns data for a normal crew-entry sport regardless of date", async () => {
    const { gameId } = await seedGame({
      sport: "soccer",
      gender: "boys",
      gameStatus: "scheduled",
      date: "2020-01-01",
    });

    const data = await getEntryPageData(gameId);
    expect(data).not.toBeNull();
  });
});
