import { NextRequest, NextResponse } from "next/server";
import {
  ADMIN_SESSION_COOKIE_NAME,
  isValidSessionValue,
} from "@/lib/auth/admin-session";
import { editRosterEntry, removeRosterEntry } from "@/lib/db/roster-admin";
import { getClientIpFromHeaders } from "@/lib/http/client-ip";
import { InvalidAdminSecretError, toErrorResponse } from "@/lib/errors";

type Params = { params: Promise<{ teamId: string; athleteId: string }> };

interface EditRosterBody {
  firstName?: string;
  lastName?: string;
  grade?: number;
  classYear?: number;
  jerseyNumber?: number | null;
  isHidden?: boolean;
}

function parseEditBody(body: unknown): EditRosterBody | null {
  if (typeof body !== "object" || body === null) {
    return null;
  }
  const { firstName, lastName, grade, classYear, jerseyNumber, isHidden } =
    body as Record<string, unknown>;
  if (
    (firstName !== undefined && typeof firstName !== "string") ||
    (lastName !== undefined && typeof lastName !== "string") ||
    (grade !== undefined && typeof grade !== "number") ||
    (classYear !== undefined && typeof classYear !== "number") ||
    (jerseyNumber !== undefined &&
      jerseyNumber !== null &&
      typeof jerseyNumber !== "number") ||
    (isHidden !== undefined && typeof isHidden !== "boolean")
  ) {
    return null;
  }
  return {
    firstName,
    lastName,
    grade,
    classYear,
    jerseyNumber,
    isHidden,
  } as EditRosterBody;
}

/** Not in contracts/roster-admin.md (a documented gap — added here, matching T019's editRosterEntry). */
export async function PATCH(
  request: NextRequest,
  { params }: Params,
): Promise<NextResponse> {
  const sessionValue = request.cookies.get(ADMIN_SESSION_COOKIE_NAME)?.value;
  if (!isValidSessionValue(sessionValue)) {
    const { status, body } = toErrorResponse(new InvalidAdminSecretError());
    return NextResponse.json(body, { status });
  }

  const { teamId, athleteId } = await params;
  const parsed = parseEditBody(await request.json().catch(() => null));
  if (!parsed) {
    return NextResponse.json(
      { error: "BadRequest", message: "Malformed request body" },
      { status: 400 },
    );
  }

  try {
    await editRosterEntry({
      teamId,
      athleteId,
      ...parsed,
      ipAddress: getClientIpFromHeaders(request.headers),
    });
    return NextResponse.json({ ok: true });
  } catch (error) {
    const { status, body } = toErrorResponse(error);
    return NextResponse.json(body, { status });
  }
}

/** Not in contracts/roster-admin.md (a documented gap — added here, matching T019's removeRosterEntry). */
export async function DELETE(
  request: NextRequest,
  { params }: Params,
): Promise<NextResponse> {
  const sessionValue = request.cookies.get(ADMIN_SESSION_COOKIE_NAME)?.value;
  if (!isValidSessionValue(sessionValue)) {
    const { status, body } = toErrorResponse(new InvalidAdminSecretError());
    return NextResponse.json(body, { status });
  }

  const { teamId, athleteId } = await params;
  try {
    await removeRosterEntry({
      teamId,
      athleteId,
      ipAddress: getClientIpFromHeaders(request.headers),
    });
    return NextResponse.json({ ok: true });
  } catch (error) {
    const { status, body } = toErrorResponse(error);
    return NextResponse.json(body, { status });
  }
}
