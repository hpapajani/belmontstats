import { and, eq, isNull } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { game } from "@/schema";
import { verifyPin } from "@/lib/auth/hash";
import { InvalidPinError, RateLimitedError } from "@/lib/errors";
import {
  assertNotRateLimited,
  isRateLimited,
  pinFailureGameRule,
  pinFailureIpRule,
} from "@/lib/auth/rate-limit";

/**
 * Verifies `pin` against `gameId`'s stored hash.
 *
 * Rate limited (2026-12-05 security audit F5, replacing the 2026-09-07 "no
 * limit" decision): after 30 WRONG guesses from one IP in 15 minutes, or 50
 * wrong guesses against one game in an hour, further attempts get a
 * RateLimitedError (HTTP 429) even if the PIN is right. Pass `ip` from the
 * request; without it only the per-game limit applies.
 *
 * A nonexistent `gameId` throws the same `InvalidPinError` as a wrong PIN
 * (never a distinct 404) — otherwise the response itself would let an
 * attacker enumerate which game IDs are real. A soft-deleted game
 * (admin-panel-ux delete-game feature) is treated identically — same
 * error, no distinct signal that it used to exist.
 */
export async function assertValidPin(
  gameId: string,
  pin: string,
  ip?: string,
): Promise<void> {
  // Already locked out? Refuse before looking at the PIN at all.
  if (
    (ip !== undefined && (await isRateLimited("pin-fail-ip", ip, pinFailureIpRule))) ||
    (await isRateLimited("pin-fail-game", gameId, pinFailureGameRule))
  ) {
    throw new RateLimitedError();
  }

  const rows = await db
    .select()
    .from(game)
    .where(and(eq(game.id, gameId), isNull(game.deletedAt)))
    .limit(1);
  const gameRow = rows[0];
  if (!gameRow || gameRow.pinRevoked || !verifyPin(pin, gameRow.pinHash)) {
    // Count this wrong guess (the count is what eventually locks the door).
    if (ip !== undefined) {
      await assertNotRateLimited("pin-fail-ip", ip, pinFailureIpRule).catch(() => {});
    }
    await assertNotRateLimited("pin-fail-game", gameId, pinFailureGameRule).catch(() => {});
    throw new InvalidPinError();
  }
}
