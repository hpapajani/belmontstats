import { NextRequest, NextResponse } from "next/server";
import {
  ADMIN_SESSION_COOKIE_NAME,
  isValidSessionValue,
} from "@/lib/auth/admin-session";

/**
 * contracts/admin-nav-logout.md: public, read-only session check for
 * SiteHeader's conditional Admin link. Uses `isValidSessionValue` +
 * `request.cookies` rather than the contract's literal `hasValidAdminSession()`
 * — that helper calls `next/headers`'s `cookies()`, which throws when
 * invoked outside a real Next.js request scope (confirmed: it does when a
 * test calls this handler directly, same class of issue documented in
 * `lib/http/client-ip.ts`'s `getClientIp()` vs `getClientIpFromHeaders()`).
 * This is functionally identical in production and directly testable.
 */
export async function GET(request: NextRequest): Promise<NextResponse> {
  const sessionValue = request.cookies.get(ADMIN_SESSION_COOKIE_NAME)?.value;
  return NextResponse.json({ isAdmin: isValidSessionValue(sessionValue) });
}
