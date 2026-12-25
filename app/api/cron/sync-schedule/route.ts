import { NextRequest, NextResponse } from "next/server";
import { sql } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { constantTimeEqual } from "@/lib/auth/hash";
import { syncAllSchedulesLogged } from "@/lib/scraper/sync";
import { runRetentionCleanup } from "@/lib/db/retention";

// Vercel's run-time limit for this function, in seconds. Without it a long sync
// is killed at the default limit and the sync lock would stay held.
export const maxDuration = 300;

/**
 * The single daily cron job. It does two things:
 *  1. T023: sync schedules/results from the external sports-data source.
 *  2. FR-025: run a trivial query first so the Supabase free-tier DB doesn't
 *     pause after a week of inactivity (this used to be its own keep-alive cron).
 */
export async function GET(request: NextRequest): Promise<NextResponse> {
  const authHeader = request.headers.get("authorization") ?? "";
  const expected = `Bearer ${process.env.CRON_SECRET}`;
  if (!process.env.CRON_SECRET || !constantTimeEqual(authHeader, expected)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  // Keep-alive ping. Runs first so it still happens even if the sync fails.
  await db.execute(sql`select 1`);

  // Daily privacy/size cleanup (old rate-limit rows, old crew IPs). It sits in its
  // own try/catch, like a Python try/except, so a cleanup failure is only logged
  // and never stops the sync below.
  try {
    const cleaned = await runRetentionCleanup();
    console.log("Retention cleanup:", cleaned);
  } catch (error) {
    console.error("Retention cleanup failed (sync continues):", error);
  }

  await syncAllSchedulesLogged();
  return NextResponse.json({ ok: true });
}
