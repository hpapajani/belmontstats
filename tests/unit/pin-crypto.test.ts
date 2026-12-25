import { describe, expect, it } from "vitest";
import { decryptPin, encryptPin } from "@/lib/auth/pin-crypto";

const KEY_A = "a".repeat(64);
const KEY_B = "b".repeat(64);

describe("pin-crypto", () => {
  it("round-trips a code", () => {
    expect(decryptPin(encryptPin("482913", KEY_A), KEY_A)).toBe("482913");
  });

  it("gives a different stored value each time (fresh random iv)", () => {
    expect(encryptPin("482913", KEY_A)).not.toBe(encryptPin("482913", KEY_A));
  });

  it("fails with the wrong key", () => {
    expect(() => decryptPin(encryptPin("482913", KEY_A), KEY_B)).toThrow();
  });

  it("fails if the stored value was tampered with", () => {
    const [iv, tag, data] = encryptPin("482913", KEY_A).split(":");
    const flipped = data!.slice(0, -1) + (data!.endsWith("0") ? "1" : "0");
    expect(() => decryptPin(`${iv}:${tag}:${flipped}`, KEY_A)).toThrow();
  });

  it("refuses to run without a valid key", () => {
    expect(() => encryptPin("482913", "too-short")).toThrow(/PIN_ENCRYPTION_KEY/);
  });
});
