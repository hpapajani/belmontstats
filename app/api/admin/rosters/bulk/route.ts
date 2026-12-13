import { NextRequest, NextResponse } from "next/server";
import {
  ADMIN_SESSION_COOKIE_NAME,
  isValidSessionValue,
} from "@/lib/auth/admin-session";
import { bulkImportRoster } from "@/lib/db/roster-admin";
import { getClientIpFromHeaders } from "@/lib/http/client-ip";
import { InvalidAdminSecretError, toErrorResponse } from "@/lib/errors";

interface BulkBody {
  teamId: string;
  paste: string;
}

function parseBody(body: unknown): BulkBody | null {
  if (typeof body !== "object" || body === null) {
    return null;
  }
  const { teamId, paste } = body as Record<string, unknown>;
  if (typeof teamId !== "string" || typeof paste !== "string") {
    return null;
  }
  return { teamId, paste };
}

/** Thin per ARCH-001 (contracts/roster-admin.md `POST /api/admin/rosters/bulk`). */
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
    const results = await bulkImportRoster(
      parsed.teamId,
      parsed.paste,
      getClientIpFromHeaders(request.headers),
    );
    return NextResponse.json({ results });
  } catch (error) {
    const { status, body } = toErrorResponse(error);
    return NextResponse.json(body, { status });
  }
}
