import { NextRequest, NextResponse } from "next/server";
import { assertValidPin } from "@/lib/auth/pin";
import { isAdminRequest } from "@/lib/auth/crew-access";
import { getClientIpFromHeaders } from "@/lib/http/client-ip";
import { toErrorResponse } from "@/lib/errors";

/**
 * Lets the entry form gate the stat-entry UI behind a real PIN check
 * before revealing any fields, rather than just showing the whole form
 * (roster included) up front and only enforcing the code at final
 * submission. Thin per ARCH-001 — no business logic beyond calling the
 * service.
 */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ gameId: string }> },
): Promise<NextResponse> {
  const { gameId } = await params;
  // Admin override: a signed-in admin needs no code.
  if (isAdminRequest(request)) {
    return NextResponse.json({ valid: true });
  }
  const body = await request.json().catch(() => null);
  const pin = (body as { pin?: unknown } | null)?.pin;
  if (typeof pin !== "string") {
    return NextResponse.json(
      { error: "BadRequest", message: "Malformed request body" },
      { status: 400 },
    );
  }

  try {
    await assertValidPin(gameId, pin, getClientIpFromHeaders(request.headers));
    return NextResponse.json({ valid: true });
  } catch (error) {
    const { status, body: errorBody } = toErrorResponse(error);
    return NextResponse.json(errorBody, { status });
  }
}
