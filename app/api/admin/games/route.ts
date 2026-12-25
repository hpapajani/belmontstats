import { NextRequest, NextResponse } from "next/server";
import {
  ADMIN_SESSION_COOKIE_NAME,
  isValidSessionValue,
} from "@/lib/auth/admin-session";
import { createGame } from "@/lib/db/admin-games";
import { getClientIpFromHeaders } from "@/lib/http/client-ip";
import { InvalidAdminSecretError, toErrorResponse } from "@/lib/errors";

interface CreateGameBody {
  teamId: string;
  opponent?: string;
  date: string;
  homeAway: "home" | "away";
  startTime?: string | null;
  eventName?: string | null;
  teamScore?: number | null;
  opponentScore?: number | null;
}

/** "meet" = a track meet or tournament: the event name is required, the opponent stays optional (dual meets). */
function isMeetWithoutName(body: unknown): boolean {
  if (typeof body !== "object" || body === null) return false;
  const { kind, eventName } = body as Record<string, unknown>;
  return kind === "meet" && !(typeof eventName === "string" && eventName.trim());
}

function parseBody(body: unknown): CreateGameBody | null {
  if (typeof body !== "object" || body === null) {
    return null;
  }
  const {
    teamId,
    opponent,
    date,
    homeAway,
    startTime,
    eventName,
    teamScore,
    opponentScore,
  } = body as Record<string, unknown>;

  if (
    typeof teamId !== "string" ||
    typeof date !== "string" ||
    (homeAway !== "home" && homeAway !== "away") ||
    (opponent !== undefined && typeof opponent !== "string") ||
    (startTime !== undefined &&
      startTime !== null &&
      typeof startTime !== "string") ||
    (eventName !== undefined &&
      eventName !== null &&
      typeof eventName !== "string") ||
    (teamScore !== undefined &&
      teamScore !== null &&
      typeof teamScore !== "number") ||
    (opponentScore !== undefined &&
      opponentScore !== null &&
      typeof opponentScore !== "number")
  ) {
    return null;
  }

  const effectiveOpponent = opponent?.trim() || eventName?.trim() || "";
  if (effectiveOpponent.length === 0) {
    return null;
  }

  return {
    teamId,
    opponent: opponent?.trim() || effectiveOpponent,
    date,
    homeAway,
    startTime: startTime ? startTime.trim() : null,
    eventName: eventName ? eventName.trim() : null,
    teamScore: teamScore ?? null,
    opponentScore: opponentScore ?? null,
  };
}

/** Thin per ARCH-001 (contracts/new-game.md `POST /api/admin/games`). */
export async function POST(request: NextRequest): Promise<NextResponse> {
  const sessionValue = request.cookies.get(ADMIN_SESSION_COOKIE_NAME)?.value;
  if (!isValidSessionValue(sessionValue)) {
    const { status, body } = toErrorResponse(new InvalidAdminSecretError());
    return NextResponse.json(body, { status });
  }

  const rawBody = await request.json().catch(() => null);
  if (isMeetWithoutName(rawBody)) {
    return NextResponse.json(
      { error: "BadRequest", message: "A meet needs an event name" },
      { status: 400 },
    );
  }
  const parsed = parseBody(rawBody);
  if (!parsed) {
    return NextResponse.json(
      { error: "BadRequest", message: "Malformed request body" },
      { status: 400 },
    );
  }

  try {
    const result = await createGame({
      ...parsed,
      ipAddress: getClientIpFromHeaders(request.headers),
    });
    return NextResponse.json(result, { status: 201 });
  } catch (error) {
    const { status, body } = toErrorResponse(error);
    return NextResponse.json(body, { status });
  }
}
