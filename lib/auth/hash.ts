import crypto from "node:crypto";

const SCRYPT_KEY_LENGTH = 64;

/** Hashes a game PIN for storage — never store the plaintext code (SEC-002). */
export function hashPin(pin: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = crypto.scryptSync(pin, salt, SCRYPT_KEY_LENGTH).toString("hex");
  return `${salt}:${hash}`;
}

/** Verifies a candidate PIN against a stored `hashPin` output, constant-time (SEC-027). */
export function verifyPin(pin: string, storedHash: string): boolean {
  const [salt, hash] = storedHash.split(":");
  if (!salt || !hash) {
    return false;
  }
  const candidate = crypto.scryptSync(pin, salt, SCRYPT_KEY_LENGTH);
  const expected = Buffer.from(hash, "hex");
  if (candidate.length !== expected.length) {
    return false;
  }
  return crypto.timingSafeEqual(candidate, expected);
}

/** Constant-time string comparison for secrets of arbitrary/differing length (SEC-027). */
export function constantTimeEqual(a: string, b: string): boolean {
  const bufA = crypto.createHash("sha256").update(a).digest();
  const bufB = crypto.createHash("sha256").update(b).digest();
  return crypto.timingSafeEqual(bufA, bufB);
}

/** Generates a new 6-digit game access code. */
export function generatePin(): string {
  return crypto.randomInt(0, 1000000).toString().padStart(6, "0");
}
