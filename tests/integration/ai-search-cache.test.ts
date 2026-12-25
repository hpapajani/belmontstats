import { beforeEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { searchCache } from "@/schema";
import {
  getCachedSummary,
  invalidateSummaryCache,
  setCachedSummary,
} from "@/lib/ai-search/cache";
import { resetDb } from "../helpers/db";

describe("search summary cache", () => {
  beforeEach(async () => {
    await resetDb();
  });

  it("returns null on a cache miss", async () => {
    expect(await getCachedSummary()).toBeNull();
  });

  it("returns the cached content on a hit", async () => {
    await setCachedSummary("Fall teams are 5-2 overall.");
    expect(await getCachedSummary()).toBe("Fall teams are 5-2 overall.");
  });

  it("treats content older than 1 hour as stale", async () => {
    await setCachedSummary("Stale content");
    await db
      .update(searchCache)
      .set({ updatedAt: new Date(Date.now() - 2 * 60 * 60 * 1000) })
      .where(eq(searchCache.key, "season-summary"));

    expect(await getCachedSummary()).toBeNull();
  });

  it("invalidation clears the cache", async () => {
    await setCachedSummary("Content to invalidate");
    await invalidateSummaryCache();
    expect(await getCachedSummary()).toBeNull();
  });

  it("setCachedSummary upserts (second call replaces the first)", async () => {
    await setCachedSummary("First");
    await setCachedSummary("Second");
    expect(await getCachedSummary()).toBe("Second");
  });
});
