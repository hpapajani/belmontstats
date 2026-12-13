import { NextRequest, NextResponse } from "next/server";
import {
  ADMIN_SESSION_COOKIE_NAME,
  isValidSessionValue,
} from "@/lib/auth/admin-session";
import { getSyncHealth } from "@/lib/scraper/sync-lock";
import { InvalidAdminSecretError, toErrorResponse } from "@/lib/errors";

/** Thin per ARCH-001 (contracts/sync-status.md `GET /api/admin/sync/status`). */
export async function GET(request: NextRequest): Promise<NextResponse> {
  const sessionValue = request.cookies.get(ADMIN_SESSION_COOKIE_NAME)?.value;
  if (!isValidSessionValue(sessionValue)) {
    const { status, body } = toErrorResponse(new InvalidAdminSecretError());
    return NextResponse.json(body, { status });
  }

  // SwimCloud was removed 2026-12-12 (legal audit T2.10: swim & dive dropped).
  const athleticnet = await getSyncHealth("athleticnet");

  return NextResponse.json({
    athleticnet: {
      lastSuccessAt: athleticnet.lastSuccessAt?.toISOString() ?? null,
      stale: athleticnet.stale,
    },
  });
}
