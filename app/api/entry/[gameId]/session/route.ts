import { NextRequest, NextResponse } from "next/server";
import { assertValidPin } from "@/lib/auth/pin";
import { isAdminRequest } from "@/lib/auth/crew-access";
import { getClientIpFromHeaders } from "@/lib/http/client-ip";
import { crewCookieName, crewCookieOptions, signCrewToken } from "@/lib/auth/crew-session";
import { toErrorResponse } from "@/lib/errors";

/**
 * Start a crew session: the crew types the game PIN ONCE, and gets a signed cookie back.
 * After that the phone sends no PIN at all. The cookie is HttpOnly, so scripts on the page
 * (and the offline queue) never see it. Thin per ARCH-001: check, set cookie, respond.
 */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ gameId: string }> },
): Promise<NextResponse> {
  const { gameId } = await params;
  // Admin override: no code needed; the admin cookie itself is accepted by every entry route.
  if (isAdminRequest(request)) {
    return NextResponse.json({ valid: true });
  }
  const body = (await request.json().catch(() => null)) as { pin?: unknown } | null;
  if (typeof body?.pin !== "string") {
    return NextResponse.json({ error: "BadRequest", message: "Malformed request body" }, { status: 400 });
  }
  try {
    await assertValidPin(gameId, body.pin, getClientIpFromHeaders(request.headers)); // wrong or revoked PIN: 403, no cookie
    const response = NextResponse.json({ valid: true });
    response.cookies.set(crewCookieName(gameId), signCrewToken(gameId), crewCookieOptions(gameId));
    return response;
  } catch (error) {
    const { status, body: errorBody } = toErrorResponse(error);
    return NextResponse.json(errorBody, { status });
  }
}
