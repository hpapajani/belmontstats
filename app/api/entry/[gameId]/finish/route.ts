import { NextRequest, NextResponse } from "next/server";
import { ADMIN_CONTRIBUTOR_NAME, assertCrewAccess } from "@/lib/auth/crew-access";
import { finishLiveGame } from "@/lib/db/box-score";
import { getClientIpFromHeaders } from "@/lib/http/client-ip";
import { toErrorResponse } from "@/lib/errors";
import { invalidateSummaryCache } from "@/lib/ai-search/cache";

/**
 * Publish: turns the live tap log into the public box score (same tables the old forms write).
 * Pressing it again after reopening republishes, including any late taps, and writes an
 * "edit" audit row each time. Thin per ARCH-001.
 */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ gameId: string }> },
): Promise<NextResponse> {
  const { gameId } = await params;
  try {
    const { asAdmin } = await assertCrewAccess(gameId, request);
    const body = (await request.json().catch(() => null)) as { contributorName?: unknown } | null;
    const name = typeof body?.contributorName === "string" ? body.contributorName.trim() : "";
    if (!name || name.length > 60) {
      return NextResponse.json({ error: "BadRequest", message: "Enter your name or initials" }, { status: 400 });
    }
    const result = await finishLiveGame({
      gameId,
      contributorName: asAdmin ? ADMIN_CONTRIBUTOR_NAME : name,
      ipAddress: getClientIpFromHeaders(request.headers),
      asAdmin,
    });
    // Same as the old submit route: the cached AI-search summary must not show stale stats.
    await invalidateSummaryCache();
    return NextResponse.json(result);
  } catch (error) {
    const { status, body: errorBody } = toErrorResponse(error);
    return NextResponse.json(errorBody, { status });
  }
}
