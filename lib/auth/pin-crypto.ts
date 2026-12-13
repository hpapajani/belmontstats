/**
 * Reversible ("two-way") protection for crew codes, so an admin can view a code
 * again instead of replacing it. The hash in `game.pin_hash` (lib/auth/hash.ts)
 * stays the thing that checks crew logins; this encrypted copy is only for the
 * admin-only "Show code" button.
 *
 * Algorithm: AES-256-GCM. GCM both scrambles the text AND adds a tag that
 * detects tampering, so a changed value fails to decrypt instead of returning
 * garbage. Python analogy: `cryptography.fernet.Fernet(key).encrypt(...)`.
 *
 * Stored format: "<iv>:<tag>:<ciphertext>", each part hex.
 *   iv  = a fresh random number per encryption (never reuse one with the same key)
 *   tag = the tamper-detection value
 *
 * The key comes from the PIN_ENCRYPTION_KEY env var: 64 hex characters
 * (32 bytes), made with `openssl rand -hex 32`. LOSING THE KEY LOSES EVERY STORED
 * CODE (they must be reissued), so back it up in a password manager.
 */
import crypto from "node:crypto";

const ALGORITHM = "aes-256-gcm";

/** Reads and validates the key. `key` is a parameter only so tests can try other keys. */
function loadKey(key: string | undefined = process.env.PIN_ENCRYPTION_KEY): Buffer {
  if (!key || !/^[0-9a-fA-F]{64}$/.test(key)) {
    throw new Error(
      "PIN_ENCRYPTION_KEY must be set to 64 hex characters (for example: openssl rand -hex 32)",
    );
  }
  return Buffer.from(key, "hex");
}

/** Encrypts a code for storage. */
export function encryptPin(pin: string, key?: string): string {
  const iv = crypto.randomBytes(12); // 12 bytes is the standard size for GCM
  const cipher = crypto.createCipheriv(ALGORITHM, loadKey(key), iv);
  const encrypted = Buffer.concat([cipher.update(pin, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [iv, tag, encrypted].map((b) => b.toString("hex")).join(":");
}

/** Decrypts a stored code. Throws if the key is wrong or the value was changed. */
export function decryptPin(stored: string, key?: string): string {
  const [ivHex, tagHex, dataHex] = stored.split(":");
  if (!ivHex || !tagHex || !dataHex) {
    throw new Error("Stored crew code is malformed");
  }
  const decipher = crypto.createDecipheriv(ALGORITHM, loadKey(key), Buffer.from(ivHex, "hex"));
  decipher.setAuthTag(Buffer.from(tagHex, "hex"));
  const decrypted = Buffer.concat([decipher.update(Buffer.from(dataHex, "hex")), decipher.final()]);
  return decrypted.toString("utf8");
}
