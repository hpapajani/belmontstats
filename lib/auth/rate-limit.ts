import { and, eq, sql } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { rateLimitBucket } from "@/schema";
import { RateLimitedError } from "@/lib/errors";

export interface RateLimitRule {
  limit: number;
  windowSeconds: number;
}

/** Per IP, guards against brute-forcing the single admin secret. */
export const adminLoginRule: RateLimitRule = {
  limit: 5,
  windowSeconds: 5 * 60,
};

/**
 * Per visitor, every search question. Most are answered from the database with
 * no Gemini call, so this is a loose guard for database and serverless load.
 */
export const searchRule: RateLimitRule = { limit: 120, windowSeconds: 60 * 60 };

/**
 * Per visitor, only questions that reach Gemini (classifier or judgment).
 * Protects the free-tier daily quota (FR-022), so it stays tight.
 */
export const geminiSearchRule: RateLimitRule = { limit: 20, windowSeconds: 60 * 60 };

/**
 * Per visitor, structured-search autocomplete (003-v3-roadmap/search-
 * architecture FR-009/research.md #5) — fires on every keystroke, so
 * sized for that traffic pattern, separate from `searchRule`'s
 * infrequent-full-question budget.
 */
export const autocompleteRule: RateLimitRule = {
  limit: 60,
  windowSeconds: 60,
};

/** Per visitor, page-view telemetry beacons: one per page load, so 60 a minute is generous. */
export const telemetryRule: RateLimitRule = { limit: 60, windowSeconds: 60 };

/**
 * Wrong game-PIN guesses per visitor IP (audit F5, reverses the 2026-09-07
 * "no PIN rate limit" decision; 30 chosen by the founder 2026-12-05).
 * Only WRONG guesses are counted, so a whole stat crew on the same school
 * wifi is not locked out by correct entries.
 */
export const pinFailureIpRule: RateLimitRule = { limit: 30, windowSeconds: 15 * 60 };

/** Wrong guesses against ONE game from any IP, so an attacker with many IPs is still capped. */
export const pinFailureGameRule: RateLimitRule = { limit: 50, windowSeconds: 60 * 60 };

/**
 * Fixed-window counter stored in Postgres (schema/rate-limit-bucket.ts) —
 * the DB this project already runs, so the check works correctly across
 * Vercel's stateless serverless invocations without a separate Redis
 * instance. `scope` namespaces unrelated limiters (e.g. "admin-login" vs
 * "search") sharing the same identifier.
 */
export async function assertNotRateLimited(
  scope: string,
  identifier: string,
  rule: RateLimitRule,
): Promise<void> {
  const windowMs = rule.windowSeconds * 1000;
  const windowStart = new Date(Math.floor(Date.now() / windowMs) * windowMs);
  const key = `${scope}:${identifier}`;

  const rows = await db
    .insert(rateLimitBucket)
    .values({ key, windowStart, count: 1 })
    .onConflictDoUpdate({
      target: [rateLimitBucket.key, rateLimitBucket.windowStart],
      set: { count: sql`${rateLimitBucket.count} + 1` },
    })
    .returning({ count: rateLimitBucket.count });

  if ((rows[0]?.count ?? 0) > rule.limit) {
    throw new RateLimitedError();
  }
}

/**
 * Looks at a counter WITHOUT adding to it: true once the window's count has
 * reached the limit. Used to refuse a visitor who is already locked out
 * before we even check their PIN, so a lucky correct guess can't get through.
 */
export async function isRateLimited(
  scope: string,
  identifier: string,
  rule: RateLimitRule,
): Promise<boolean> {
  const windowMs = rule.windowSeconds * 1000;
  const windowStart = new Date(Math.floor(Date.now() / windowMs) * windowMs);
  const [row] = await db
    .select({ count: rateLimitBucket.count })
    .from(rateLimitBucket)
    .where(
      and(
        eq(rateLimitBucket.key, `${scope}:${identifier}`),
        eq(rateLimitBucket.windowStart, windowStart),
      ),
    )
    .limit(1);
  return (row?.count ?? 0) >= rule.limit;
}
