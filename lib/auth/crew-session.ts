/**
 * Crew session: the "wristband" a stats-crew member gets after typing the game's
 * PIN once, so they do not have to send the PIN with every tap.
 *
 * How it works (in Python terms, this is like `hmac.new(secret, msg, sha256)`):
 *   token = "<gameId>.<expiresAt>.<signature>"
 * The signature is made with a private key only the server knows
 * (CREW_SESSION_SECRET). Nobody can invent or change a token without that key,
 * and a token only works for the ONE game it was made for.
 *
 * The token travels in an HttpOnly cookie, which page scripts cannot read, so
 * the offline queue on the phone never holds a credential (decision Q. 5).
 * Revoking the PIN still locks the crew out because the routes also check
 * game.pinRevoked on every request (see app/api/entry/[gameId]/events/route.ts).
 */
import crypto from "node:crypto";
import { constantTimeEqual } from "./hash";

/** How long a session lasts after the PIN is typed: long enough for a game, short enough to expire by the next day. */
export const CREW_SESSION_SECONDS = 12 * 60 * 60;

const MIN_SECRET_LENGTH = 32;

/**
 * Reads the signing key. Refuses to run without a long enough one, the same
 * fail-fast habit as lib/db/client.ts has for DATABASE_URL. Deliberately NOT
 * ADMIN_SECRET: a leaked crew key must never unlock the admin panel (decision Q. 6).
 */
function secret(): string {
  const value = process.env.CREW_SESSION_SECRET;
  if (!value || value.length < MIN_SECRET_LENGTH) {
    throw new Error(
      `CREW_SESSION_SECRET must be set to at least ${MIN_SECRET_LENGTH} random characters (for example: openssl rand -hex 32)`,
    );
  }
  return value;
}

const sign = (payload: string) => crypto.createHmac("sha256", secret()).update(payload).digest("hex");

/** Makes a token for one game. `nowMs` is a parameter only so tests can pretend it is a different time. */
export function signCrewToken(gameId: string, nowMs: number = Date.now()): string {
  const expiresAt = Math.floor(nowMs / 1000) + CREW_SESSION_SECONDS;
  const payload = `${gameId}.${expiresAt}`;
  return `${payload}.${sign(payload)}`;
}

/** True only if the token is genuine, is for THIS game, and has not expired. */
export function verifyCrewToken(token: string | undefined, gameId: string, nowMs: number = Date.now()): boolean {
  if (!token) return false;
  const parts = token.split(".");
  if (parts.length !== 3) return false;
  const [tokenGame, expiresAt, signature] = parts as [string, string, string];
  if (tokenGame !== gameId) return false; // a pass for another game never works here
  if (!constantTimeEqual(signature, sign(`${tokenGame}.${expiresAt}`))) return false; // forged or edited
  return Number(expiresAt) > Math.floor(nowMs / 1000); // not expired
}

/** One cookie per game, so passes for different games never get mixed up. */
export const crewCookieName = (gameId: string) => `crew_${gameId}`;

/**
 * Cookie settings: HttpOnly (page scripts cannot read it), Secure in production
 * (HTTPS only), SameSite=Lax, and limited to this game's API path.
 */
export function crewCookieOptions(gameId: string) {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax" as const,
    path: `/api/entry/${gameId}`,
    maxAge: CREW_SESSION_SECONDS,
  };
}
