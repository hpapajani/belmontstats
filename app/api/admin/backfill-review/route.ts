import { NextRequest, NextResponse } from "next/server";
import {
  ADMIN_SESSION_COOKIE_NAME,
  isValidSessionValue,
} from "@/lib/auth/admin-session";
import { listPendingAthletes } from "@/lib/db/backfill-review";
import { InvalidAdminSecretError, toErrorResponse } from "@/lib/errors";

/** GET /admin/backfill-review's data source — every historical-backfill result still awaiting a roster decision. */
export async function GET(request: NextRequest): Promise<NextResponse> {
  const sessionValue = request.cookies.get(ADMIN_SESSION_COOKIE_NAME)?.value;
  if (!isValidSessionValue(sessionValue)) {
    const { status, body } = toErrorResponse(new InvalidAdminSecretError());
    return NextResponse.json(body, { status });
  }

  const groups = await listPendingAthletes();
  return NextResponse.json({ groups });
}
