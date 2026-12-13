import { NextRequest, NextResponse } from "next/server";
import { sql } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { constantTimeEqual } from "@/lib/auth/hash";

/**
 * FR-025: a trivial query on a schedule (vercel.json cron) keeps the
 * Supabase free-tier DB from pausing after a week of inactivity, so the
 * first visitor after an off-season gap doesn't hit a cold/paused DB.
 */
export async function GET(request: NextRequest): Promise<NextResponse> {
  const authHeader = request.headers.get("authorization") ?? "";
  const expected = `Bearer ${process.env.CRON_SECRET}`;
  if (!process.env.CRON_SECRET || !constantTimeEqual(authHeader, expected)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  await db.execute(sql`select 1`);
  return NextResponse.json({ ok: true });
}
