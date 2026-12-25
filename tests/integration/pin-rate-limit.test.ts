import { beforeEach, describe, expect, it } from "vitest";
import { assertValidPin } from "@/lib/auth/pin";
import { InvalidPinError, RateLimitedError } from "@/lib/errors";
import { resetDb } from "../helpers/db";
import { seedGame } from "../helpers/seed";

/** Audit F5: 30 wrong PINs per IP per 15 minutes, then locked out (even for the right PIN). */
describe("PIN rate limit", () => {
  beforeEach(async () => {
    await resetDb();
  });

  it("locks an IP out after 30 wrong guesses, even if the next one is correct", async () => {
    const { gameId, pin } = await seedGame({ sport: "soccer", gender: "girls", gameStatus: "awaiting_stats" });
    const ip = "203.0.113.9";
    for (let i = 0; i < 30; i++) {
      await expect(assertValidPin(gameId, "000000", ip)).rejects.toThrow(InvalidPinError);
    }
    await expect(assertValidPin(gameId, "000000", ip)).rejects.toThrow(RateLimitedError);
    await expect(assertValidPin(gameId, pin, ip)).rejects.toThrow(RateLimitedError);
  });

  it("a correct PIN still works below the limit, and other IPs are unaffected", async () => {
    const { gameId, pin } = await seedGame({ sport: "soccer", gender: "girls", gameStatus: "awaiting_stats" });
    for (let i = 0; i < 5; i++) {
      await expect(assertValidPin(gameId, "000000", "203.0.113.9")).rejects.toThrow(InvalidPinError);
    }
    await expect(assertValidPin(gameId, pin, "203.0.113.9")).resolves.toBeUndefined();
    await expect(assertValidPin(gameId, pin, "203.0.113.10")).resolves.toBeUndefined();
  });
});
