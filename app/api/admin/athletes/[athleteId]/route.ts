import { NextRequest, NextResponse } from "next/server";
import { denyUnlessAdmin } from "@/lib/auth/admin-route";
import { editAthlete } from "@/lib/db/athlete-admin";
import { getClientIpFromHeaders } from "@/lib/http/client-ip";
import { isUuid } from "@/lib/http/uuid";
import { toErrorResponse } from "@/lib/errors";

type Params = { params: Promise<{ athleteId: string }> };

const bad = () => NextResponse.json({ error: "BadRequest", message: "Malformed request body" }, { status: 400 });

/** PATCH /api/admin/athletes/[athleteId]: saves name, class year, hidden switch and the nickname list. */
export async function PATCH(request: NextRequest, { params }: Params): Promise<NextResponse> {
  const denied = denyUnlessAdmin(request);
  if (denied) return denied;

  const { athleteId } = await params;
  if (!isUuid(athleteId)) return bad();
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (typeof body !== "object" || body === null) return bad();
  const { firstName, lastName, classYear, isHidden, nicknames } = body;
  // Each field is optional, but if it is present it must have the right type.
  if (
    (firstName !== undefined && typeof firstName !== "string") ||
    (lastName !== undefined && typeof lastName !== "string") ||
    (classYear !== undefined && typeof classYear !== "number") ||
    (isHidden !== undefined && typeof isHidden !== "boolean") ||
    (nicknames !== undefined && (!Array.isArray(nicknames) || nicknames.some((n) => typeof n !== "string")))
  ) {
    return bad();
  }

  try {
    await editAthlete({
      athleteId,
      firstName: firstName as string | undefined,
      lastName: lastName as string | undefined,
      classYear: classYear as number | undefined,
      isHidden: isHidden as boolean | undefined,
      nicknames: nicknames as string[] | undefined,
      ipAddress: getClientIpFromHeaders(request.headers),
    });
    return NextResponse.json({ ok: true });
  } catch (error) {
    const { status, body: errBody } = toErrorResponse(error);
    return NextResponse.json(errBody, { status });
  }
}
