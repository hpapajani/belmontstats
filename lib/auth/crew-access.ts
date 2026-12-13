import { and, eq, isNull } from "drizzle-orm";
import type { NextRequest } from "next/server";
import { db } from "@/lib/db/client";
import { game } from "@/schema";
import { InvalidPinError, SessionExpiredError } from "@/lib/errors";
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
export async function assertCrewAccess(gameId: string, request: NextRequest): Promise<void> {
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
}
