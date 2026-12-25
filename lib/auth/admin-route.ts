import { NextRequest, NextResponse } from "next/server";
import { ADMIN_SESSION_COOKIE_NAME, isValidSessionValue } from "@/lib/auth/admin-session";
import { InvalidAdminSecretError, toErrorResponse } from "@/lib/errors";

/**
 * The admin-login check every /api/admin route starts with, in one place.
 * Returns a ready 401 response when there is no valid admin cookie, or null when
 * the caller may continue. Usage:  `const denied = denyUnlessAdmin(request); if (denied) return denied;`
 */
export function denyUnlessAdmin(request: NextRequest): NextResponse | null {
  if (isValidSessionValue(request.cookies.get(ADMIN_SESSION_COOKIE_NAME)?.value)) {
    return null;
  }
  const { status, body } = toErrorResponse(new InvalidAdminSecretError());
  return NextResponse.json(body, { status });
}
