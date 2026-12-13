import { NextRequest, NextResponse } from "next/server";
import { assertValidPin } from "@/lib/auth/pin";
import { submitBoxScore } from "@/lib/db/box-score";
import { getClientIpFromHeaders } from "@/lib/http/client-ip";
import { toErrorResponse } from "@/lib/errors";
import { invalidateSummaryCache } from "@/lib/ai-search/cache";

/** Same limits as the live-tracking events route: stops oversized or silly requests early. */
const MAX_BODY_BYTES = 64 * 1024;
const MAX_NAME_LENGTH = 60;

interface EntryRequestBody {
  pin: string;
  contributorName: string;
  stats: { athleteId: string; statFields: unknown }[];
}

function parseBody(body: unknown): EntryRequestBody | null {
  if (typeof body !== "object" || body === null) {
    return null;
  }
  const { pin, contributorName, stats } = body as Record<string, unknown>;
  if (
    typeof pin !== "string" ||
    typeof contributorName !== "string" ||
    contributorName.trim().length === 0 ||
    contributorName.length > MAX_NAME_LENGTH ||
    !Array.isArray(stats)
  ) {
    return null;
  }
  return { pin, contributorName, stats: stats as EntryRequestBody["stats"] };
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
    await assertValidPin(gameId, body.pin, getClientIpFromHeaders(request.headers));
    const result = await submitBoxScore({
      gameId,
      contributorName: body.contributorName,
      stats: body.stats,
      ipAddress: getClientIpFromHeaders(request.headers),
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
