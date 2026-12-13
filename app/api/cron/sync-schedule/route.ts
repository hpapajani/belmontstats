import { NextRequest, NextResponse } from "next/server";
import { constantTimeEqual } from "@/lib/auth/hash";
import { syncAllSchedules } from "@/lib/scraper/sync";

// Vercel's run-time limit for this function, in seconds. Without it a long sync
// is killed at the default limit and the sync lock would stay held.
export const maxDuration = 300;

/** T023: scheduled schedule/result sync from the external sports-data source. */
export async function GET(request: NextRequest): Promise<NextResponse> {
  const authHeader = request.headers.get("authorization") ?? "";
  const expected = `Bearer ${process.env.CRON_SECRET}`;
  if (!process.env.CRON_SECRET || !constantTimeEqual(authHeader, expected)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  await syncAllSchedules();
  return NextResponse.json({ ok: true });
}
