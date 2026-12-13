import { beforeEach, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { rateLimitBucket, searchCache } from "@/schema";
import {
  CAPS,
  getAvailability,
  pacificDay,
  recordGeminiFailure,
  recordGeminiSuccess,
  reserveQuestion,
} from "@/lib/ai-search/limits";
import { getCachedJson, setCachedJson, invalidateSummaryCache } from "@/lib/ai-search/cache";
import { logFallthrough } from "@/lib/ai-search/fallthrough";
import { sanitizeContext } from "@/lib/ai-search/follow-up";
import { resetDb } from "../helpers/db";
import { seedAthlete, seedGame } from "../helpers/seed";

vi.setConfig({ testTimeout: 120_000, hookTimeout: 120_000 });

const dayStart = () => new Date(`${pacificDay(Date.now())}T00:00:00.000Z`);
const hourStart = () => new Date(Math.floor(Date.now() / 3_600_000) * 3_600_000);

describe("Gemini caps, per-IP limits and the circuit breaker", () => {
  beforeEach(async () => {
    await resetDb();
  });

  it("allows Gemini-bound questions until the daily cap, then refuses", async () => {
    await db.insert(rateLimitBucket).values({ key: "gem:day", windowStart: dayStart(), count: CAPS.dailyGeminiQuestions - 1 });
    expect(await reserveQuestion("1.1.1.1", "lookup")).toBeNull();
    expect(await reserveQuestion("1.1.1.1", "lookup")).toBe("cap");
    const a = await getAvailability("1.1.1.1");
    expect(a).toMatchObject({ geminiOk: false, judgmentAvailable: false, reason: "cap" });
  });

  it("counts a classified judgment question once against the daily cap", async () => {
    expect(await reserveQuestion("1.1.1.1", "lookup")).toBeNull();
    expect(await reserveQuestion("1.1.1.1", "judgment", { alreadyCounted: true })).toBeNull();
    const [row] = await db.select().from(rateLimitBucket);
    expect(row?.key).toBe("gem:day");
    expect(row?.count).toBe(1);
  });

  it("limits judgment calls per day and per IP per hour", async () => {
    await db.insert(rateLimitBucket).values({ key: `gem:judg-ip:2.2.2.2`, windowStart: hourStart(), count: CAPS.judgmentPerIpPerHour });
    expect(await reserveQuestion("2.2.2.2", "judgment")).toBe("judgment_cap");
    // a different visitor is unaffected
    expect(await reserveQuestion("3.3.3.3", "judgment")).toBeNull();

    await db.update(rateLimitBucket).set({ count: CAPS.dailyJudgment }).where(eq(rateLimitBucket.key, "gem:judg-day"));
    const a = await getAvailability("4.4.4.4");
    expect(a).toMatchObject({ geminiOk: true, judgmentAvailable: false, reason: "judgment_cap" });
    expect(await reserveQuestion("4.4.4.4", "lookup")).toBeNull(); // lookup tier still allowed
  });

  it("a 429 blocks every Gemini call until the day rolls over", async () => {
    await recordGeminiFailure("5.5.5.5", "rate_limited");
    expect(await getAvailability("6.6.6.6")).toMatchObject({ geminiOk: false, reason: "breaker" });
    expect(await reserveQuestion("6.6.6.6", "lookup")).toBe("breaker");
  });

  it("three failures in a row open the breaker, and a success resets the count", async () => {
    await recordGeminiFailure("7.7.7.7", "other");
    await recordGeminiFailure("7.7.7.8", "other");
    await recordGeminiSuccess();
    await recordGeminiFailure("7.7.7.9", "other");
    await recordGeminiFailure("7.7.7.10", "other");
    expect((await getAvailability("8.8.8.8")).geminiOk).toBe(true);
    await recordGeminiFailure("7.7.7.11", "other");
    expect((await getAvailability("8.8.8.8")).reason).toBe("breaker");
  });

  it("stops a visitor after 5 failures an hour", async () => {
    await db.insert(rateLimitBucket).values({ key: "gem:fail:9.9.9.9", windowStart: hourStart(), count: CAPS.failuresPerIpPerHour });
    expect((await getAvailability("9.9.9.9")).reason).toBe("ip_failures");
    expect((await getAvailability("9.9.9.10")).geminiOk).toBe(true);
  });
});

describe("answer cache and invalidation", () => {
  beforeEach(async () => {
    await resetDb();
  });

  it("returns a cached answer until it expires and clears answers and judgments on a stat write", async () => {
    await setCachedJson("ans:boys soccer record|", { hello: "world" });
    await setCachedJson("judg:a:b", { hello: "judgment" });
    expect(await getCachedJson("ans:boys soccer record|", 60_000)).toEqual({ hello: "world" });
    await db.update(searchCache).set({ updatedAt: new Date(Date.now() - 2 * 60 * 60 * 1000) }).where(eq(searchCache.key, "ans:boys soccer record|"));
    expect(await getCachedJson("ans:boys soccer record|", 60 * 60 * 1000)).toBeNull();
    await setCachedJson("ans:boys soccer record|", { hello: "world" });
    await invalidateSummaryCache();
    expect(await getCachedJson("ans:boys soccer record|", 60_000)).toBeNull();
    expect(await getCachedJson("judg:a:b", 60_000)).toBeNull();
  });

  it("keeps the breaker row when answers are invalidated", async () => {
    await recordGeminiFailure("1.1.1.1", "rate_limited");
    await invalidateSummaryCache();
    expect((await getAvailability("1.1.1.1")).reason).toBe("breaker");
  });
});

describe("follow-up context verification", () => {
  beforeEach(async () => {
    await resetDb();
  });

  it("keeps ids that exist and drops the rest", async () => {
    const { teamId, gameId } = await seedGame({ sport: "soccer", gender: "boys" });
    const athleteId = await seedAthlete(teamId);
    const fake = "11111111-1111-4111-8111-111111111111";
    const ctx = await sanitizeContext([
      { shape: "leaders", teamId, athleteIds: [athleteId, fake] },
      { shape: "last", teamId: fake, gameId },
      { shape: "record", teamId: fake },
    ]);
    expect(ctx).toEqual([
      { shape: "leaders", teamId, athleteIds: [athleteId] },
      { shape: "last", gameId },
    ]);
  });

  it("ignores a malformed context", async () => {
    expect(await sanitizeContext("junk")).toEqual([]);
    expect(await sanitizeContext([{ shape: "record", teamId: "not-a-uuid" }])).toEqual([]);
  });
});

describe("fall-through log", () => {
  it("never throws, even when the table has not been created yet", async () => {
    await expect(logFallthrough({ maskedText: "who leads [team]", shape: "none", declined: true })).resolves.toBeUndefined();
  });
});
