import { NextRequest, NextResponse } from "next/server";
import {
  ADMIN_SESSION_COOKIE_NAME,
  isValidSessionValue,
} from "@/lib/auth/admin-session";
import { getRosterDashboard } from "@/lib/db/roster-admin";
import { InvalidAdminSecretError, toErrorResponse } from "@/lib/errors";

/** Thin per ARCH-001 (contracts/roster-admin.md `GET /api/admin/rosters/dashboard`). */
export async function GET(request: NextRequest): Promise<NextResponse> {
  const sessionValue = request.cookies.get(ADMIN_SESSION_COOKIE_NAME)?.value;
  if (!isValidSessionValue(sessionValue)) {
    const { status, body } = toErrorResponse(new InvalidAdminSecretError());
    return NextResponse.json(body, { status });
  }

  try {
    const dashboard = await getRosterDashboard();
    return NextResponse.json(dashboard);
  } catch (error) {
    const { status, body } = toErrorResponse(error);
    return NextResponse.json(body, { status });
  }
}
