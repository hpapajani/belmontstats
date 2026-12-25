import { NextRequest, NextResponse } from "next/server";
import {
  ADMIN_SESSION_COOKIE_NAME,
  isValidSessionValue,
} from "@/lib/auth/admin-session";
import { searchAthlete } from "@/lib/db/roster-admin";
import { InvalidAdminSecretError, toErrorResponse } from "@/lib/errors";

/** Thin per ARCH-001 (contracts/roster-admin.md `GET /api/admin/rosters/search?name=&classYear=`). */
export async function GET(request: NextRequest): Promise<NextResponse> {
  const sessionValue = request.cookies.get(ADMIN_SESSION_COOKIE_NAME)?.value;
  if (!isValidSessionValue(sessionValue)) {
    const { status, body } = toErrorResponse(new InvalidAdminSecretError());
    return NextResponse.json(body, { status });
  }

  const { searchParams } = new URL(request.url);
  const name = searchParams.get("name");
  const classYearParam = searchParams.get("classYear");
  if (!name || !classYearParam || Number.isNaN(Number(classYearParam))) {
    return NextResponse.json(
      {
        error: "BadRequest",
        message: "name and classYear query params are required",
      },
      { status: 400 },
    );
  }

  try {
    const match = await searchAthlete(name, Number(classYearParam));
    return NextResponse.json({ match });
  } catch (error) {
    const { status, body } = toErrorResponse(error);
    return NextResponse.json(body, { status });
  }
}
