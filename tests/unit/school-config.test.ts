import { describe, expect, it } from "vitest";
import { resolveMaxPrepsUrl } from "@/config/school.config";

describe("resolveMaxPrepsUrl", () => {
  it("returns the per-gender override when present", () => {
    const offering = {
      maxPrepsTeamUrl: "https://example.com/base/",
      maxPrepsTeamUrlByGender: { girls: "https://example.com/girls/" },
    };
    expect(resolveMaxPrepsUrl(offering, "girls")).toBe(
      "https://example.com/girls/",
    );
  });

  it("falls back to the base URL when no override exists for that gender", () => {
    const offering = {
      maxPrepsTeamUrl: "https://example.com/base/",
      maxPrepsTeamUrlByGender: { girls: "https://example.com/girls/" },
    };
    expect(resolveMaxPrepsUrl(offering, "boys")).toBe(
      "https://example.com/base/",
    );
  });

  it("returns null when a gender's override is explicitly null, even with a base URL set", () => {
    const offering = {
      maxPrepsTeamUrl: "https://example.com/base/",
      maxPrepsTeamUrlByGender: { girls: null },
    };
    expect(resolveMaxPrepsUrl(offering, "girls")).toBeNull();
  });

  it("returns null when neither the base URL nor an override is set", () => {
    const offering = { maxPrepsTeamUrl: null };
    expect(resolveMaxPrepsUrl(offering, "boys")).toBeNull();
  });
});
