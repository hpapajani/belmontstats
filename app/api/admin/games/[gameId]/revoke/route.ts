import { NextRequest, NextResponse } from "next/server";
import {
  ADMIN_SESSION_COOKIE_NAME,
  isValidSessionValue,
} from "@/lib/auth/admin-session";
import { revokePin } from "@/lib/db/admin-games";
import { getClientIpFromHeaders } from "@/lib/http/client-ip";
import { InvalidAdminSecretError, toErrorResponse } from "@/lib/errors";

/**
 * Thin per ARCH-001 (contracts/game-edit-and-pin.md `POST
 * /api/admin/games/[gameId]/revoke`) — true revoke, no reissue. The
 * client-side confirmation gate (FR-007) happens before this ever fires;
 * this route has no further confirmation step of its own.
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
    await revokePin(gameId, getClientIpFromHeaders(request.headers));
    return NextResponse.json({ gameId });
  } catch (error) {
    const { status, body } = toErrorResponse(error);
    return NextResponse.json(body, { status });
  }
}
