import { and, eq, isNull } from "drizzle-orm";
import type { NextRequest } from "next/server";
import { db } from "@/lib/db/client";
import { game } from "@/schema";
import { InvalidPinError, RecordNotFoundError, SessionExpiredError } from "@/lib/errors";
import { ADMIN_SESSION_COOKIE_NAME, isValidSessionValue } from "@/lib/auth/admin-session";
import { crewCookieName, verifyCrewToken } from "./crew-session";

/**
 * The gate for every live-tracking request (events, finish). Two checks, in this order:
 *
 *  1. Is the crew cookie present, genuine, for THIS game and not expired?
 *     If not: 401 SessionExpiredError. The phone keeps its queue and asks for the code again.
 *  2. Has an admin revoked the game's PIN since the cookie was made?
 *     If so: 403 InvalidPinError. The phone stops sending and shows the "revoked" message.
 *
 * The second check runs on EVERY request, which is why revoking a PIN locks a crew out at once
 * even though their cookie is still valid for hours.
 */
/** True when the request carries a valid ADMIN login cookie (read straight off the request, so routes and tests can use it). */
export function isAdminRequest(request: NextRequest): boolean {
  return isValidSessionValue(request.cookies.get(ADMIN_SESSION_COOKIE_NAME)?.value);
}

/** The name every admin edit is recorded under. */
export const ADMIN_CONTRIBUTOR_NAME = "Admin";

/**
 * Admin override (admin overhaul Q. 19): a signed-in admin may enter stats for ANY game
 * without a crew code, even when the crew code was revoked. This is checked on the SERVER
 * with the signed admin cookie, so hiding a dialog in the browser is never the only protection.
 * The game itself must still exist and not be deleted.
 *
 * Returns `{ asAdmin }` so callers can attribute the edit to "Admin".
 */
export async function assertCrewAccess(gameId: string, request: NextRequest): Promise<{ asAdmin: boolean }> {
  if (isAdminRequest(request)) {
    const [exists] = await db
      .select({ id: game.id })
      .from(game)
      .where(and(eq(game.id, gameId), isNull(game.deletedAt)))
      .limit(1);
    if (!exists) throw new RecordNotFoundError("Game");
    return { asAdmin: true };
  }
  const token = request.cookies.get(crewCookieName(gameId))?.value;
  if (!verifyCrewToken(token, gameId)) {
    throw new SessionExpiredError();
  }
  const [row] = await db
    .select({ pinRevoked: game.pinRevoked })
    .from(game)
    .where(and(eq(game.id, gameId), isNull(game.deletedAt)))
    .limit(1);
  if (!row || row.pinRevoked) {
    throw new InvalidPinError();
  }
  return { asAdmin: false };
}
