import { and, eq, sql } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { rateLimitBucket, searchCache } from "@/schema";

/** Starting values from AI-SEARCH-PLAN.md sections 6b and 7. Tune against the AI Studio limits. */
export const CAPS = {
  /** Gemini-bound questions a day, all visitors, both tiers. Router answers never count. */
  dailyGeminiQuestions: 200,
  /** Judgment-tier calls a day, all visitors. Keep below Hydrogen's free daily limit. */
  dailyJudgment: 8,
  judgmentPerIpPerHour: 3,
  failuresPerIpPerHour: 5,
} as const;

const TEN_MIN = 10 * 60 * 1000;
const PACIFIC = "America/Los_Angeles";

/** The Pacific calendar day a timestamp falls in, as YYYY-MM-DD. The quota resets at midnight Pacific. */
export function pacificDay(now: number): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: PACIFIC,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(now));
}

/** Epoch ms of the next midnight Pacific. */
export function nextPacificMidnight(now: number): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: PACIFIC,
    hour12: false,
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(new Date(now));
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value ?? 0);
  const secondsIntoDay = (get("hour") % 24) * 3600 + get("minute") * 60 + get("second");
  return now + (86400 - secondsIntoDay) * 1000;
}

// ---- circuit breaker (pure transitions, stored as one search_cache row) ----

export interface BreakerState {
  /** Gemini calls are blocked until this epoch ms. */
  openUntil: number;
  /** True once opened by repeated failures: the next call after expiry is a probe that reopens on failure. */
  probe: boolean;
  /** Timestamps of recent consecutive failures. */
  fails: number[];
}

export const CLOSED_BREAKER: BreakerState = { openUntil: 0, probe: false, fails: [] };

export function isBreakerOpen(s: BreakerState, now: number): boolean {
  return now < s.openUntil;
}

export type FailureKind = "rate_limited" | "other";

/** 429: stop until midnight Pacific. Otherwise 3 failures in a row within 10 minutes open it for 10 minutes. */
export function applyFailure(s: BreakerState, kind: FailureKind, now: number): BreakerState {
  if (kind === "rate_limited") {
    return { openUntil: nextPacificMidnight(now), probe: false, fails: [] };
  }
  if (s.probe && now >= s.openUntil) {
    return { openUntil: now + TEN_MIN, probe: true, fails: [] };
  }
  const fails = [...s.fails.filter((t) => now - t < TEN_MIN), now];
  if (fails.length >= 3) return { openUntil: now + TEN_MIN, probe: true, fails: [] };
  return { ...s, fails };
}

export function applySuccess(): BreakerState {
  return CLOSED_BREAKER;
}

const BREAKER_KEY = "gemini-breaker";

async function readBreaker(): Promise<BreakerState> {
  try {
    const [row] = await db
      .select({ content: searchCache.content })
      .from(searchCache)
      .where(eq(searchCache.key, BREAKER_KEY))
      .limit(1);
    if (!row) return CLOSED_BREAKER;
    const parsed = JSON.parse(row.content) as Partial<BreakerState>;
    return {
      openUntil: typeof parsed.openUntil === "number" ? parsed.openUntil : 0,
      probe: parsed.probe === true,
      fails: Array.isArray(parsed.fails)
        ? parsed.fails.filter((n): n is number => typeof n === "number")
        : [],
    };
  } catch {
    return CLOSED_BREAKER;
  }
}

async function writeBreaker(state: BreakerState): Promise<void> {
  const content = JSON.stringify(state);
  await db
    .insert(searchCache)
    .values({ key: BREAKER_KEY, content })
    .onConflictDoUpdate({
      target: searchCache.key,
      set: { content, updatedAt: sql`now()` },
    });
}

// ---- counters (rate_limit_bucket) ----

async function bump(key: string, windowStart: Date): Promise<number> {
  const rows = await db
    .insert(rateLimitBucket)
    .values({ key, windowStart, count: 1 })
    .onConflictDoUpdate({
      target: [rateLimitBucket.key, rateLimitBucket.windowStart],
      set: { count: sql`${rateLimitBucket.count} + 1` },
    })
    .returning({ count: rateLimitBucket.count });
  return rows[0]?.count ?? 1;
}

async function peek(key: string, windowStart: Date): Promise<number> {
  const [row] = await db
    .select({ count: rateLimitBucket.count })
    .from(rateLimitBucket)
    .where(and(eq(rateLimitBucket.key, key), eq(rateLimitBucket.windowStart, windowStart)))
    .limit(1);
  return row?.count ?? 0;
}

const dayStart = (now: number) => new Date(`${pacificDay(now)}T00:00:00.000Z`);
const hourStart = (now: number) => new Date(Math.floor(now / 3_600_000) * 3_600_000);

export type DenyReason = "cap" | "breaker" | "ip_failures" | "judgment_cap";

export interface Availability {
  /** Any Gemini call may be made right now. */
  geminiOk: boolean;
  /** The judgment tier (and judgment suggestions) are available. */
  judgmentAvailable: boolean;
  reason?: DenyReason;
}

/** Read-only check, used to set `judgmentAvailable` on every response. */
export async function getAvailability(ip: string, now = Date.now()): Promise<Availability> {
  try {
    const [breaker, daily, judgDaily, ipFails] = await Promise.all([
      readBreaker(),
      peek("gem:day", dayStart(now)),
      peek("gem:judg-day", dayStart(now)),
      peek(`gem:fail:${ip}`, hourStart(now)),
    ]);
    if (isBreakerOpen(breaker, now)) return { geminiOk: false, judgmentAvailable: false, reason: "breaker" };
    if (daily >= CAPS.dailyGeminiQuestions) return { geminiOk: false, judgmentAvailable: false, reason: "cap" };
    if (ipFails >= CAPS.failuresPerIpPerHour) return { geminiOk: false, judgmentAvailable: false, reason: "ip_failures" };
    if (judgDaily >= CAPS.dailyJudgment) return { geminiOk: true, judgmentAvailable: false, reason: "judgment_cap" };
    return { geminiOk: true, judgmentAvailable: true };
  } catch (e) {
    console.error("[ai-search] could not read Gemini counters", e);
    // If the counters can't be read, fail closed: never spend quota blind.
    return { geminiOk: false, judgmentAvailable: false, reason: "cap" };
  }
}

/**
 * Reserves one Gemini-bound question (counts once against the daily cap) and,
 * for the judgment tier, one judgment slot. Returns null when allowed.
 */
export async function reserveQuestion(
  ip: string,
  tier: "lookup" | "judgment",
  opts: { now?: number; alreadyCounted?: boolean } = {},
): Promise<DenyReason | null> {
  const now = opts.now ?? Date.now();
  const a = await getAvailability(ip, now);
  if (!a.geminiOk) return a.reason ?? "cap";
  if (tier === "judgment" && !a.judgmentAvailable) return "judgment_cap";
  if (!opts.alreadyCounted) {
    const daily = await bump("gem:day", dayStart(now));
    if (daily > CAPS.dailyGeminiQuestions) return "cap";
  }
  if (tier === "judgment") {
    const [judgDay, judgIp] = await Promise.all([
      bump("gem:judg-day", dayStart(now)),
      bump(`gem:judg-ip:${ip}`, hourStart(now)),
    ]);
    if (judgDay > CAPS.dailyJudgment || judgIp > CAPS.judgmentPerIpPerHour) return "judgment_cap";
  }
  return null;
}

export async function recordGeminiFailure(
  ip: string,
  kind: FailureKind,
  now = Date.now(),
): Promise<void> {
  try {
    const breaker = await readBreaker();
    await Promise.all([
      writeBreaker(applyFailure(breaker, kind, now)),
      bump(`gem:fail:${ip}`, hourStart(now)),
    ]);
  } catch {
    // limits bookkeeping must never break an answer
  }
}

export async function recordGeminiSuccess(): Promise<void> {
  try {
    const breaker = await readBreaker();
    if (breaker.fails.length > 0 || breaker.probe) await writeBreaker(applySuccess());
  } catch {
    // ignore
  }
}
