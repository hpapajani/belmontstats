/**
 * The sync run log (admin overhaul, T23). Every sync or backfill writes one row
 * to `sync_run` (start, finish, result or error). The Sync page reads it, and
 * the incremental backfill uses the newest successful row as its start date.
 */
import { and, desc, eq } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { syncRun } from "@/schema";
import { schoolConfig } from "@/config/school.config";
import vercelConfig from "@/vercel.json";

export type SyncRunSource = "maxpreps_schedule" | "athleticnet" | "maxpreps_backfill";
export type SyncRunStatus = "running" | "success" | "partial" | "failed";

/** Opens a log row and returns its id. */
export async function startRun(source: SyncRunSource): Promise<string> {
  const [row] = await db.insert(syncRun).values({ source }).returning({ id: syncRun.id });
  return row!.id;
}

/** Closes a log row. Never throws: a logging problem must not break the sync itself. */
export async function finishRun(
  id: string,
  result: { status: Exclude<SyncRunStatus, "running">; summary?: string; error?: string },
): Promise<void> {
  try {
    await db
      .update(syncRun)
      .set({ finishedAt: new Date(), status: result.status, summary: result.summary ?? null, error: result.error ?? null })
      .where(eq(syncRun.id, id));
  } catch (e) {
    console.error("could not write sync_run", e);
  }
}

/**
 * Runs `fn` between startRun and finishRun. On an exception the row is marked
 * failed with the error text and the exception is re-thrown unchanged.
 * `fn` returns the human summary plus an optional status ("partial" = stopped early).
 */
export async function withRunLog<T>(
  source: SyncRunSource,
  fn: () => Promise<{ value: T; summary: string; status?: "success" | "partial" }>,
): Promise<T> {
  const id = await startRun(source);
  try {
    const { value, summary, status } = await fn();
    await finishRun(id, { status: status ?? "success", summary });
    return value;
  } catch (error) {
    await finishRun(id, { status: "failed", error: error instanceof Error ? error.message : String(error) });
    throw error;
  }
}

/** Start time of the newest SUCCESSFUL run of a source (null = it has never succeeded). */
export async function getLastSuccessStart(source: SyncRunSource): Promise<Date | null> {
  const [row] = await db
    .select({ startedAt: syncRun.startedAt })
    .from(syncRun)
    .where(and(eq(syncRun.source, source), eq(syncRun.status, "success")))
    .orderBy(desc(syncRun.startedAt))
    .limit(1);
  return row?.startedAt ?? null;
}

// ---------- Source table for the Sync page ----------

export type SourceStatus = "ok" | "stale" | "failing" | "not_set_up";

export interface SourceDefinition {
  key: SyncRunSource;
  label: string;
  /** What this source updates, in plain words. */
  updates: string;
  /** True when the daily cron job runs it. */
  onCron: boolean;
  /** Days without a success before it counts as Stale (null = never stale; manual-only). */
  staleAfterDays: number | null;
  /** Reason shown when the source cannot run yet; null = it can run. */
  notSetUpReason: string | null;
}

export function getSourceDefinitions(): SourceDefinition[] {
  const athleticNetConfigured = schoolConfig.sports.some((s) => Boolean(s.athleticNetTeamUrl));
  return [
    {
      key: "maxpreps_schedule",
      label: "MaxPreps schedules",
      updates: "Game dates, opponents and final scores for every team",
      onCron: true,
      staleAfterDays: 3,
      notSetUpReason: null,
    },
    {
      key: "athleticnet",
      label: "Athletic.net track and cross country",
      updates: "Meet results for cross country, indoor track and outdoor track",
      onCron: false,
      staleAfterDays: null,
      notSetUpReason: athleticNetConfigured
        ? null
        : "Athletic.net access is not set up yet, so there is nothing to run.",
    },
    {
      key: "maxpreps_backfill",
      label: "Historical backfill",
      updates: "Adds past-season games that are not on the site yet (only events since the last run)",
      onCron: false,
      staleAfterDays: null,
      notSetUpReason: null,
    },
  ];
}

export interface SourceRow extends SourceDefinition {
  status: SourceStatus;
  lastRunAt: Date | null;
  lastResult: string;
  nextRunAt: Date | null;
}

/** Pure status rule, separated so it can be unit tested without a database. */
export function computeStatus(
  def: Pick<SourceDefinition, "staleAfterDays" | "notSetUpReason">,
  latest: { status: string } | null,
  lastSuccessAt: Date | null,
  now: Date = new Date(),
): SourceStatus {
  if (def.notSetUpReason) return "not_set_up";
  if (latest?.status === "failed") return "failing";
  if (def.staleAfterDays !== null) {
    const limit = def.staleAfterDays * 24 * 60 * 60 * 1000;
    if (!lastSuccessAt || now.getTime() - lastSuccessAt.getTime() > limit) return "stale";
  }
  return "ok";
}

/**
 * Next time the daily cron fires, read from vercel.json. Only understands the
 * simple "M H * * *" (every day at H:M UTC) shape the project uses; anything else
 * returns null and the page says "Scheduled".
 */
export function nextCronRun(now: Date = new Date(), schedule: string | undefined = vercelConfig.crons[0]?.schedule): Date | null {
  const m = schedule ? /^(\d+) (\d+) \* \* \*$/.exec(schedule) : null;
  if (!m) return null;
  const next = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), Number(m[2]), Number(m[1])));
  if (next.getTime() <= now.getTime()) next.setUTCDate(next.getUTCDate() + 1);
  return next;
}

/** Everything the Sync page and the nav badge need, one row per source. */
export async function getSourceRows(now: Date = new Date()): Promise<SourceRow[]> {
  const rows: SourceRow[] = [];
  for (const def of getSourceDefinitions()) {
    const [latest] = await db
      .select()
      .from(syncRun)
      .where(eq(syncRun.source, def.key))
      .orderBy(desc(syncRun.startedAt))
      .limit(1);
    const lastSuccessAt = await getLastSuccessStart(def.key);
    const status = computeStatus(def, latest ?? null, lastSuccessAt, now);
    let lastResult = "Nothing run yet";
    if (latest) {
      if (latest.status === "failed") lastResult = `Failed: ${latest.error ?? "unknown error"}`;
      else if (latest.status === "running") lastResult = "Running now";
      else lastResult = latest.summary ?? "Done";
    }
    rows.push({
      ...def,
      status,
      lastRunAt: latest?.startedAt ?? null,
      lastResult,
      nextRunAt: def.onCron ? nextCronRun(now) : null,
    });
  }
  return rows;
}
