import { eq, like, or, sql } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { searchCache } from "@/schema";
import { invalidateNameIndex } from "./name-index";

const SUMMARY_KEY = "season-summary";
const MAX_AGE_MS = 60 * 60 * 1000; // 1 hour, resolved in /speckit-clarify (FR-008/SC-004)

/** Returns the cached fallback summary if present and fresh; null otherwise (caller rebuilds). */
export async function getCachedSummary(): Promise<string | null> {
  const [row] = await db
    .select({ content: searchCache.content, updatedAt: searchCache.updatedAt })
    .from(searchCache)
    .where(eq(searchCache.key, SUMMARY_KEY))
    .limit(1);
  if (!row) {
    return null;
  }
  const age = Date.now() - row.updatedAt.getTime();
  return age <= MAX_AGE_MS ? row.content : null;
}

/** Atomic upsert, mirroring lib/auth/rate-limit.ts's pattern for the same stateless-serverless constraint. */
export async function setCachedSummary(content: string): Promise<void> {
  await db
    .insert(searchCache)
    .values({ key: SUMMARY_KEY, content })
    .onConflictDoUpdate({
      target: searchCache.key,
      set: { content, updatedAt: sql`now()` },
    });
}

/** Router answers live for an hour, judgments for a day (AI-SEARCH-PLAN.md sections 6b and 7). */
export const ANSWER_TTL_MS = 60 * 60 * 1000;
export const JUDGMENT_TTL_MS = 24 * 60 * 60 * 1000;

/** Generic JSON cache row, used for answers (`ans:` keys) and judgments (`judg:` keys). */
export async function getCachedJson<T>(key: string, maxAgeMs: number): Promise<T | null> {
  try {
    const [row] = await db
      .select({ content: searchCache.content, updatedAt: searchCache.updatedAt })
      .from(searchCache)
      .where(eq(searchCache.key, key))
      .limit(1);
    if (!row || Date.now() - row.updatedAt.getTime() > maxAgeMs) return null;
    return JSON.parse(row.content) as T;
  } catch {
    return null;
  }
}

export async function setCachedJson(key: string, value: unknown): Promise<void> {
  try {
    const content = JSON.stringify(value);
    await db
      .insert(searchCache)
      .values({ key, content })
      .onConflictDoUpdate({ target: searchCache.key, set: { content, updatedAt: sql`now()` } });
  } catch {
    // caching is best effort
  }
}

/**
 * Called from both stat-write paths (entry API and stat-sync): clears the
 * season summary, every cached router answer and judgment, and the in-memory
 * name index, so the next question rebuilds from fresh data.
 */
export async function invalidateSummaryCache(): Promise<void> {
  invalidateNameIndex();
  await db
    .delete(searchCache)
    .where(or(eq(searchCache.key, SUMMARY_KEY), like(searchCache.key, "ans:%"), like(searchCache.key, "judg:%")));
}
