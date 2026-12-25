import { NextRequest, NextResponse } from "next/server";
import {
  ADMIN_SESSION_COOKIE_NAME,
  isValidSessionValue,
} from "@/lib/auth/admin-session";
import { revokeAndReissuePin } from "@/lib/db/admin-games";
import { getClientIpFromHeaders } from "@/lib/http/client-ip";
import { InvalidAdminSecretError, toErrorResponse } from "@/lib/errors";

/**
 * Thin per ARCH-001. Session checked here too (defense in depth, research.md
 * #1) even though the `(protected)` layout already guards the page that
 * links to this route — reads straight off `NextRequest.cookies` rather
 * than `next/headers`' `cookies()`, since a route handler already has the
 * request object (contracts/admin-auth.md `POST /api/admin/games/[gameId]/revoke-pin`).
 */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ gameId: string }> },
): Promise<NextResponse> {
  const sessionValue = request.cookies.get(ADMIN_SESSION_COOKIE_NAME)?.value;
  if (!isValidSessionValue(sessionValue)) {
    const { status, body } = toErrorResponse(new InvalidAdminSecretError());
    return NextResponse.json(body, { status });
  }

  const { gameId } = await params;
  try {
    const result = await revokeAndReissuePin(
      gameId,
      getClientIpFromHeaders(request.headers),
    );
    return NextResponse.json(result);
  } catch (error) {
    const { status, body } = toErrorResponse(error);
    return NextResponse.json(body, { status });
  }
}
