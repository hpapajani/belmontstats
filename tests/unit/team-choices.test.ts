import { describe, expect, it } from "vitest";
import { schoolConfig } from "@/config/school.config";
import { buildTeamChoices, defaultSeason } from "@/lib/admin/team-choices";
import { parseBulkLine } from "@/lib/roster/bulk-parse";

describe("buildTeamChoices", () => {
  it("lists every real team once with a plain label (no duplicate basketball, no raw values)", () => {
    const choices = buildTeamChoices(schoolConfig.sports);
    const labels = choices.map((c) => c.label);
    expect(new Set(labels).size).toBe(labels.length);
    expect(labels).toContain("Boys Basketball");
    expect(labels).toContain("Girls Basketball");
    expect(labels.filter((l) => l.includes("Basketball"))).toHaveLength(2);
    expect(labels).toContain("Girls Field Hockey");
    for (const l of labels) expect(l).not.toMatch(/_/);
  });
  it("de-duplicates even when the config lists a sport twice", () => {
    const c = buildTeamChoices([
      { sport: "basketball", genders: ["boys", "girls"] },
      { sport: "basketball", genders: ["girls"], season: "winter" },
    ]);
    expect(c.map((x) => x.key).sort()).toEqual(["basketball:boys", "basketball:girls"]);
    expect(c.find((x) => x.key === "basketball:girls")?.season).toBe("winter");
  });
});

describe("defaultSeason", () => {
  it("fills the winter season by its starting year", () => {
    expect(defaultSeason(new Date(2027, 0, 15))).toEqual({ seasonType: "winter", year: 2026 });
    expect(defaultSeason(new Date(2026, 11, 13))).toEqual({ seasonType: "winter", year: 2026 });
    expect(defaultSeason(new Date(2026, 9, 1))).toEqual({ seasonType: "fall", year: 2026 });
  });
});

describe("parseBulkLine", () => {
  const now = new Date("2026-12-13T12:00:00Z");
  it("accepts name, year and optional number", () => {
    expect(parseBulkLine("Sarah Chen,2027,7", now)).toMatchObject({ ok: true, firstName: "Sarah", lastName: "Chen", classYear: 2027, jerseyNumber: 7 });
    expect(parseBulkLine("Jordan Lee,2028", now)).toMatchObject({ ok: true, jerseyNumber: null });
  });
  it("explains why a line fails", () => {
    expect(parseBulkLine("Cher,2027", now)).toEqual({ ok: false, reason: "Name must include first and last name" });
    expect(parseBulkLine("A B", now)).toMatchObject({ ok: false });
    expect(parseBulkLine("A B,1800", now)).toMatchObject({ ok: false, reason: expect.stringContaining("graduation year") });
    expect(parseBulkLine("A B,2027,x", now)).toEqual({ ok: false, reason: "Jersey number must be a whole number" });
  });
});
