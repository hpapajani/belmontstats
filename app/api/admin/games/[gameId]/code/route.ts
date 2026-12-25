import { NextRequest, NextResponse } from "next/server";
import { denyUnlessAdmin } from "@/lib/auth/admin-route";
import { getCrewCode, issueCrewCode } from "@/lib/db/admin-games";
import { getClientIpFromHeaders } from "@/lib/http/client-ip";
import { toErrorResponse } from "@/lib/errors";

type Params = { params: Promise<{ gameId: string }> };

/**
 * GET = "Show code" (admin only): decrypts and returns the game's crew code so you never
 * have to replace a code just because you forgot it. The response is never cached.
 */
export async function GET(request: NextRequest, { params }: Params): Promise<NextResponse> {
  const denied = denyUnlessAdmin(request);
  if (denied) return denied;
  const { gameId } = await params;
  try {
    const shown = await getCrewCode(gameId);
    return NextResponse.json(shown, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    const { status, body } = toErrorResponse(error);
    return NextResponse.json(body, { status });
  }
}

/**
 * POST = "Get crew code": issues the FIRST code for a game. Refuses (409) if one was already
 * issued, so it can never silently replace a code the crew may hold. Replace uses
 * POST /api/admin/games/[gameId]/revoke-pin; turn off uses .../revoke.
 */
export async function POST(request: NextRequest, { params }: Params): Promise<NextResponse> {
  const denied = denyUnlessAdmin(request);
  if (denied) return denied;
  const { gameId } = await params;
  try {
    const result = await issueCrewCode(gameId, getClientIpFromHeaders(request.headers));
    return NextResponse.json(result, { status: 201, headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    const { status, body } = toErrorResponse(error);
    return NextResponse.json(body, { status });
  }
}
