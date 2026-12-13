import { NextRequest, NextResponse } from "next/server";
import {
  ADMIN_SESSION_COOKIE_NAME,
  isValidSessionValue,
} from "@/lib/auth/admin-session";
import { runSync } from "@/lib/scraper/run-sync";
import { syncAllSchedulesLogged } from "@/lib/scraper/sync";
import { runIncrementalBackfill } from "@/lib/scraper/maxpreps-backfill";

// Vercel run-time limit in seconds; the backfill and schedule scan pause between requests.
export const maxDuration = 300;
import { InvalidAdminSecretError, toErrorResponse } from "@/lib/errors";
import type { SyncSource } from "@/lib/scraper/types";

type Params = { params: Promise<{ source: string }> };

/**
 * "maxpreps" is handled separately from `SyncSource` (athleticnet)
 * — it has no `sync_status` row/lock (schema/sync-status.ts's `sync_source`
 * enum only ever covered the two zero-fallback sync pipelines, FR-046).
 * MaxPreps's schedule sync doesn't need that lock: its per-row upserts are
 * already idempotent/failure-isolated (T057 IRON RULE), so a manual
 * trigger racing the 6-hourly cron just does some redundant work, not
 * anything unsafe.
 */
function isSyncSource(value: string): value is SyncSource {
  return value === "athleticnet"; // "swimcloud" removed 2026-12-12 (legal audit T2.10)
}

/** Thin per ARCH-001 (contracts/sync-status.md `POST /api/admin/sync/[source]`, manual trigger). */
export async function POST(
  request: NextRequest,
  { params }: Params,
): Promise<NextResponse> {
  const sessionValue = request.cookies.get(ADMIN_SESSION_COOKIE_NAME)?.value;
  if (!isValidSessionValue(sessionValue)) {
    const { status, body } = toErrorResponse(new InvalidAdminSecretError());
    return NextResponse.json(body, { status });
  }

  const { source } = await params;

  if (source === "maxpreps") {
    try {
      const { gamesProcessed, teamsProcessed } = await syncAllSchedulesLogged();
      return NextResponse.json({
        resultsUpdated: gamesProcessed,
        teamsProcessed,
        syncedAt: new Date().toISOString(),
      });
    } catch (error) {
      const { status, body } = toErrorResponse(error);
      return NextResponse.json(body, { status });
    }
  }

  // Incremental historical backfill (adds only events since the last successful run).
  if (source === "maxpreps-backfill") {
    try {
      const result = await runIncrementalBackfill();
      return NextResponse.json({
        resultsUpdated: result.totals.inserted,
        stoppedEarly: result.stoppedEarly,
        failedTeams: result.totals.failedTeams,
        syncedAt: new Date().toISOString(),
      });
    } catch (error) {
      const { status, body } = toErrorResponse(error);
      return NextResponse.json(body, { status });
    }
  }

  if (!isSyncSource(source)) {
    return NextResponse.json(
      { error: "BadRequest", message: "Unknown sync source" },
      { status: 400 },
    );
  }

  try {
    const result = await runSync(source);
    return NextResponse.json(result);
  } catch (error) {
    const { status, body } = toErrorResponse(error);
    return NextResponse.json(body, { status });
  }
}
