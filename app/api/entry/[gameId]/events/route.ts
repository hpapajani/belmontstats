import { NextRequest, NextResponse } from "next/server";
import { ADMIN_CONTRIBUTOR_NAME, assertCrewAccess } from "@/lib/auth/crew-access";
import { MAX_OPS_PER_REQUEST, applyOps, listEvents } from "@/lib/db/game-events";
import { toErrorResponse } from "@/lib/errors";

/** Larger than any real batch of 50 plays (each is a few hundred bytes); stops a bad client flooding us. */
const MAX_BODY_BYTES = 64 * 1024;
const MAX_NAME_LENGTH = 60;

/**
 * POST: the phone sends a batch of up to 50 operations (add or remove a play) and gets one
 * answer per operation, in order. A bad play is answered "rejected" and never blocks the rest.
 */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ gameId: string }> },
): Promise<NextResponse> {
  const { gameId } = await params;
  try {
    const { asAdmin } = await assertCrewAccess(gameId, request);

    const text = await request.text();
    if (text.length > MAX_BODY_BYTES) {
      return NextResponse.json({ error: "BadRequest", message: "Request is too large" }, { status: 413 });
    }
    let body: { contributorName?: unknown; ops?: unknown } | null = null;
    try {
      body = JSON.parse(text);
    } catch {
      body = null;
    }
    const name = typeof body?.contributorName === "string" ? body.contributorName.trim() : "";
    const ops = body?.ops;
    if (!name || name.length > MAX_NAME_LENGTH || !Array.isArray(ops) || ops.length === 0 || ops.length > MAX_OPS_PER_REQUEST) {
      return NextResponse.json(
        { error: "BadRequest", message: `Send a name and 1 to ${MAX_OPS_PER_REQUEST} operations` },
        { status: 400 },
      );
    }

    const results = await applyOps(gameId, asAdmin ? ADMIN_CONTRIBUTOR_NAME : name, ops, asAdmin);
    return NextResponse.json({ results });
  } catch (error) {
    const { status, body: errorBody } = toErrorResponse(error);
    return NextResponse.json(errorBody, { status });
  }
}

/** GET: the live plays so far, when the game was last published, and how many plays arrived after that. */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ gameId: string }> },
): Promise<NextResponse> {
  const { gameId } = await params;
  try {
    const { asAdmin } = await assertCrewAccess(gameId, request);
    return NextResponse.json(await listEvents(gameId, asAdmin));
  } catch (error) {
    const { status, body: errorBody } = toErrorResponse(error);
    return NextResponse.json(errorBody, { status });
  }
}
