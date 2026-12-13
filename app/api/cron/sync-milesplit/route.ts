import { NextRequest, NextResponse } from "next/server";
import { constantTimeEqual } from "@/lib/auth/hash";
import { runSync } from "@/lib/scraper/run-sync";

// Vercel's run-time limit for this function, in seconds. Without it a long sync
// is killed at the default limit and the sync lock would stay held.
export const maxDuration = 300;

/** T063 (US8, FR-029): weekly MileSplit sync — same CRON_SECRET pattern as /api/cron/sync-schedule. */
export async function GET(request: NextRequest): Promise<NextResponse> {
  const authHeader = request.headers.get("authorization") ?? "";
  const expected = `Bearer ${process.env.CRON_SECRET}`;
  if (!process.env.CRON_SECRET || !constantTimeEqual(authHeader, expected)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const result = await runSync("milesplit");
    return NextResponse.json({ ok: true, ...result });
  } catch {
    // runSync already logs the failure, so this just reports ok: false.
    return NextResponse.json({ ok: false }, { status: 200 });
  }
}
