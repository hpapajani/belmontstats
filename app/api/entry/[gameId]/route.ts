import { NextRequest, NextResponse } from "next/server";
import { assertValidPin } from "@/lib/auth/pin";
import { ADMIN_CONTRIBUTOR_NAME, assertCrewAccess, isAdminRequest } from "@/lib/auth/crew-access";
import { submitBoxScore } from "@/lib/db/box-score";
import { getClientIpFromHeaders } from "@/lib/http/client-ip";
import { toErrorResponse } from "@/lib/errors";
import { invalidateSummaryCache } from "@/lib/ai-search/cache";

/** Same limits as the live-tracking events route: stops oversized or silly requests early. */
const MAX_BODY_BYTES = 64 * 1024;
const MAX_NAME_LENGTH = 60;

interface EntryRequestBody {
  /** The old forms send the access code with every submit. The new post-game form sends none and uses its cookie. */
  pin: string | null;
  contributorName: string;
  stats: { athleteId: string; statFields: unknown }[];
}

function parseBody(body: unknown): EntryRequestBody | null {
  if (typeof body !== "object" || body === null) {
    return null;
  }
  const { pin, contributorName, stats } = body as Record<string, unknown>;
  if (
    (pin !== undefined && typeof pin !== "string") ||
    typeof contributorName !== "string" ||
    contributorName.trim().length === 0 ||
    contributorName.length > MAX_NAME_LENGTH ||
    !Array.isArray(stats)
  ) {
    return null;
  }
  return { pin: pin ?? null, contributorName, stats: stats as EntryRequestBody["stats"] };
}

/** Thin per ARCH-001: parse input, call services, return response. */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ gameId: string }> },
): Promise<NextResponse> {
  const { gameId } = await params;
  // Read the raw text first so we can reject a huge body before parsing it.
  const text = await request.text();
  if (text.length > MAX_BODY_BYTES) {
    return NextResponse.json(
      { error: "BadRequest", message: "Request is too large" },
      { status: 413 },
    );
  }
  let parsed: unknown = null;
  try {
    parsed = JSON.parse(text);
  } catch {
    parsed = null;
  }
  const body = parseBody(parsed);
  if (!body) {
    return NextResponse.json(
      { error: "BadRequest", message: "Malformed request body" },
      { status: 400 },
    );
  }

  try {
    // Two ways in: a PIN in the body (old forms) or the crew cookie (live screen and new post-game form).
    // A third way in: a signed-in admin needs no code at all (admin override).
    const asAdmin = isAdminRequest(request);
    if (asAdmin) {
      await assertCrewAccess(gameId, request); // only checks the game exists
    } else if (body.pin !== null) {
      await assertValidPin(gameId, body.pin, getClientIpFromHeaders(request.headers));
    } else {
      await assertCrewAccess(gameId, request);
    }
    const result = await submitBoxScore({
      gameId,
      // Admin edits are always recorded as "Admin", whatever name the form sent.
      contributorName: asAdmin ? ADMIN_CONTRIBUTOR_NAME : body.contributorName,
      stats: body.stats,
      ipAddress: getClientIpFromHeaders(request.headers),
      asAdmin,
    });
    // 003-v3-roadmap/search-architecture FR-008: crew stat submission is
    // one of the two write paths the cached fallback summary must stay
    // fresh against (the other is lib/scraper/stat-sync.ts).
    await invalidateSummaryCache();
    return NextResponse.json(result);
  } catch (error) {
    const { status, body: errorBody } = toErrorResponse(error);
    return NextResponse.json(errorBody, { status });
  }
}
