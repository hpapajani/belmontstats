import { NextRequest, NextResponse } from "next/server";
import {
  ADMIN_SESSION_COOKIE_NAME,
  isValidSessionValue,
} from "@/lib/auth/admin-session";
import { createRosterEntry } from "@/lib/db/roster-admin";
import { getClientIpFromHeaders } from "@/lib/http/client-ip";
import { InvalidAdminSecretError, toErrorResponse } from "@/lib/errors";

interface CreateRosterBody {
  teamId: string;
  firstName: string;
  lastName: string;
  classYear: number;
  reuseAthleteId: string | null;
  jerseyNumber: number | null;
  isGoalie: boolean;
}

function parseBody(body: unknown): CreateRosterBody | null {
  if (typeof body !== "object" || body === null) {
    return null;
  }
  const {
    teamId,
    firstName,
    lastName,
    classYear,
    reuseAthleteId,
    jerseyNumber,
    isGoalie,
  } = body as Record<string, unknown>;
  if (
    typeof teamId !== "string" ||
    typeof firstName !== "string" ||
    typeof lastName !== "string" ||
    typeof classYear !== "number" ||
    (reuseAthleteId !== null && typeof reuseAthleteId !== "string") ||
    (jerseyNumber !== undefined &&
      jerseyNumber !== null &&
      typeof jerseyNumber !== "number") ||
    (isGoalie !== undefined && typeof isGoalie !== "boolean")
  ) {
    return null;
  }
  return {
    teamId,
    firstName,
    lastName,
    classYear,
    reuseAthleteId: reuseAthleteId ?? null,
    jerseyNumber: (jerseyNumber as number | null | undefined) ?? null,
    isGoalie: (isGoalie as boolean | undefined) ?? false,
  };
}

/** Thin per ARCH-001 (contracts/roster-admin.md `POST /api/admin/rosters`, one-at-a-time create). */
export async function POST(request: NextRequest): Promise<NextResponse> {
  const sessionValue = request.cookies.get(ADMIN_SESSION_COOKIE_NAME)?.value;
  if (!isValidSessionValue(sessionValue)) {
    const { status, body } = toErrorResponse(new InvalidAdminSecretError());
    return NextResponse.json(body, { status });
  }

  const parsed = parseBody(await request.json().catch(() => null));
  if (!parsed) {
    return NextResponse.json(
      { error: "BadRequest", message: "Malformed request body" },
      { status: 400 },
    );
  }

  try {
    const result = await createRosterEntry({
      ...parsed,
      ipAddress: getClientIpFromHeaders(request.headers),
    });
    return NextResponse.json(result, { status: 201 });
  } catch (error) {
    const { status, body } = toErrorResponse(error);
    return NextResponse.json(body, { status });
  }
}
