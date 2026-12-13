import { NextRequest, NextResponse } from "next/server";
import {
  ADMIN_SESSION_COOKIE_NAME,
  isValidSessionValue,
} from "@/lib/auth/admin-session";
import { addAllLooksFine } from "@/lib/db/backfill-review";
import { getClientIpFromHeaders } from "@/lib/http/client-ip";
import { InvalidAdminSecretError, toErrorResponse } from "@/lib/errors";

interface AddAllBody {
  teamId: string;
}

function parseBody(body: unknown): AddAllBody | null {
  if (typeof body !== "object" || body === null) {
    return null;
  }
  const { teamId } = body as Record<string, unknown>;
  if (typeof teamId !== "string") {
    return null;
  }
  return { teamId };
}

/** Thin per ARCH-001 — contracts/backfill-add-all.md POST /api/admin/backfill-review/add-all. */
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

  const results = await addAllLooksFine(
    parsed.teamId,
    getClientIpFromHeaders(request.headers),
  );
  return NextResponse.json({ results });
}
