import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  CREW_SESSION_SECONDS,
  crewCookieName,
  crewCookieOptions,
  signCrewToken,
  verifyCrewToken,
} from "@/lib/auth/crew-session";

const GAME = "11111111-1111-1111-1111-111111111111";
const OTHER_GAME = "22222222-2222-2222-2222-222222222222";
const SECRET = "test-secret-test-secret-test-secret-1234";

let saved: string | undefined;
beforeEach(() => {
  saved = process.env.CREW_SESSION_SECRET;
  process.env.CREW_SESSION_SECRET = SECRET;
});
afterEach(() => {
  if (saved === undefined) delete process.env.CREW_SESSION_SECRET;
  else process.env.CREW_SESSION_SECRET = saved;
});

describe("crew session token", () => {
  const now = 1_800_000_000_000; // a fixed pretend "current time" so the tests never depend on the clock

  it("accepts a fresh token for the same game", () => {
    expect(verifyCrewToken(signCrewToken(GAME, now), GAME, now + 1000)).toBe(true);
  });

  it("rejects a token made for a different game", () => {
    expect(verifyCrewToken(signCrewToken(GAME, now), OTHER_GAME, now)).toBe(false);
  });

  it("rejects an expired token", () => {
    const token = signCrewToken(GAME, now);
    expect(verifyCrewToken(token, GAME, now + (CREW_SESSION_SECONDS - 5) * 1000)).toBe(true);
    expect(verifyCrewToken(token, GAME, now + (CREW_SESSION_SECONDS + 5) * 1000)).toBe(false);
  });

  it("rejects a token whose expiry was edited to last longer", () => {
    const [game, , signature] = signCrewToken(GAME, now).split(".");
    const edited = `${game}.${Math.floor(now / 1000) + 999_999}.${signature}`;
    expect(verifyCrewToken(edited, GAME, now)).toBe(false);
  });

  it("rejects a token signed with a different secret", () => {
    const token = signCrewToken(GAME, now);
    process.env.CREW_SESSION_SECRET = "another-secret-another-secret-another-99";
    expect(verifyCrewToken(token, GAME, now)).toBe(false);
  });

  it("rejects missing, empty and garbage tokens", () => {
    for (const bad of [undefined, "", "abc", "a.b", "a.b.c.d", "a.b.c"]) {
      expect(verifyCrewToken(bad, GAME, now)).toBe(false);
    }
  });

  it("refuses to work without a long enough secret (fail fast)", () => {
    delete process.env.CREW_SESSION_SECRET;
    expect(() => signCrewToken(GAME)).toThrow(/CREW_SESSION_SECRET/);
    process.env.CREW_SESSION_SECRET = "too-short";
    expect(() => signCrewToken(GAME)).toThrow(/at least 32/);
  });
});

describe("crew cookie", () => {
  it("has one name per game and cannot be read by page scripts", () => {
    expect(crewCookieName(GAME)).toBe(`crew_${GAME}`);
    expect(crewCookieName(GAME)).not.toBe(crewCookieName(OTHER_GAME));
    const options = crewCookieOptions(GAME);
    expect(options.httpOnly).toBe(true);
    expect(options.sameSite).toBe("lax");
    expect(options.path).toBe(`/api/entry/${GAME}`);
    expect(options.maxAge).toBe(CREW_SESSION_SECONDS);
  });
});
