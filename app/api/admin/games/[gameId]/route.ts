import { NextRequest, NextResponse } from "next/server";
import {
  ADMIN_SESSION_COOKIE_NAME,
  isValidSessionValue,
} from "@/lib/auth/admin-session";
import { deleteGame, editGame } from "@/lib/db/admin-games";
import { getClientIpFromHeaders } from "@/lib/http/client-ip";
import { InvalidAdminSecretError, toErrorResponse } from "@/lib/errors";

type Params = { params: Promise<{ gameId: string }> };

interface EditGameBody {
  opponent?: string;
  date?: string;
  homeAway?: "home" | "away";
  teamScore?: number | null;
  opponentScore?: number | null;
  startTime?: string | null;
  eventName?: string | null;
}

function parseBody(body: unknown): EditGameBody | null {
  if (typeof body !== "object" || body === null) {
    return null;
  }
  const {
    opponent,
    date,
    homeAway,
    teamScore,
    opponentScore,
    startTime,
    eventName,
  } = body as Record<string, unknown>;
  if (
    (opponent !== undefined && typeof opponent !== "string") ||
    (date !== undefined && typeof date !== "string") ||
    (homeAway !== undefined && homeAway !== "home" && homeAway !== "away") ||
    (teamScore !== undefined &&
      teamScore !== null &&
      typeof teamScore !== "number") ||
    (opponentScore !== undefined &&
      opponentScore !== null &&
      typeof opponentScore !== "number") ||
    (startTime !== undefined &&
      startTime !== null &&
      typeof startTime !== "string") ||
    (eventName !== undefined &&
      eventName !== null &&
      typeof eventName !== "string")
  ) {
    return null;
  }
  return {
    opponent,
    date,
    homeAway,
    teamScore,
    opponentScore,
    startTime,
    eventName,
  } as EditGameBody;
}

/** Thin per ARCH-001 (contracts/game-edit-and-pin.md `PATCH /api/admin/games/[gameId]`). */
export async function PATCH(
  request: NextRequest,
  { params }: Params,
): Promise<NextResponse> {
  const sessionValue = request.cookies.get(ADMIN_SESSION_COOKIE_NAME)?.value;
  if (!isValidSessionValue(sessionValue)) {
    const { status, body } = toErrorResponse(new InvalidAdminSecretError());
    return NextResponse.json(body, { status });
  }

  const { gameId } = await params;
  const parsed = parseBody(await request.json().catch(() => null));
  if (!parsed) {
    return NextResponse.json(
      { error: "BadRequest", message: "Malformed request body" },
      { status: 400 },
    );
  }

  try {
    await editGame({
      gameId,
      ...parsed,
      ipAddress: getClientIpFromHeaders(request.headers),
    });
    return NextResponse.json({ ok: true });
  } catch (error) {
    const { status, body } = toErrorResponse(error);
    return NextResponse.json(body, { status });
  }
}

/** Admin-panel-ux delete-game feature: soft-delete (see admin-games.ts's deleteGame). */
export async function DELETE(
  request: NextRequest,
  { params }: Params,
): Promise<NextResponse> {
  const sessionValue = request.cookies.get(ADMIN_SESSION_COOKIE_NAME)?.value;
  if (!isValidSessionValue(sessionValue)) {
    const { status, body } = toErrorResponse(new InvalidAdminSecretError());
    return NextResponse.json(body, { status });
  }

  const { gameId } = await params;

  try {
    await deleteGame(gameId, getClientIpFromHeaders(request.headers));
    return NextResponse.json({ ok: true });
  } catch (error) {
    const { status, body } = toErrorResponse(error);
    return NextResponse.json(body, { status });
  }
}
