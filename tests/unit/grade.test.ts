import { describe, expect, it } from "vitest";
import { computeGrade } from "@/lib/athlete/grade";

describe("computeGrade", () => {
  it("returns null when classYear is null (caller falls back to stored grade)", () => {
    expect(computeGrade(null, new Date("2026-09-15"))).toBeNull();
  });

  it("computes grade 9-12 before August 1 of senior year", () => {
    // Viewed 2026-07-31 (before rollover): still the 2025-26 school year, ending 2026.
    // A senior graduates at the end of THIS school year: classYear = 2026.
    expect(computeGrade(2026, new Date("2026-07-31"))).toEqual({
      kind: "grade",
      value: 12,
    });
    // A freshman graduates 3 years after this school year ends: classYear = 2029.
    expect(computeGrade(2029, new Date("2026-07-31"))).toEqual({
      kind: "grade",
      value: 9,
    });
  });

  it("flips to alumni on/after August 1 of graduation year", () => {
    // Class of 2026, viewed on 2026-08-01 (rollover day): the 2025-26 school
    // year has ended, this senior has now graduated.
    expect(computeGrade(2026, new Date("2026-08-01"))).toEqual({
      kind: "alumni",
    });
  });

  it("treats a classYear many years in the past as alumni", () => {
    expect(computeGrade(2015, new Date("2026-09-15"))).toEqual({
      kind: "alumni",
    });
  });

  it("computes a low grade for a classYear far in the future (incoming class)", () => {
    // Viewed 2026-09-15 (rolled over into the 2026-27 school year, ending 2027).
    // classYear 2036 is 9 years out.
    expect(computeGrade(2036, new Date("2026-09-15"))).toEqual({
      kind: "grade",
      value: 3,
    });
  });

  it("boundary: rollover on August 1 advances the computed grade by one", () => {
    const classOf2027 = 2027;
    // 2026-07-31: still the 2025-26 school year (ending 2026) -> 1 year out -> grade 11
    expect(computeGrade(classOf2027, new Date("2026-07-31"))).toEqual({
      kind: "grade",
      value: 11,
    });
    // 2026-08-01: now the 2026-27 school year (ending 2027) -> 0 years out -> grade 12
    expect(computeGrade(classOf2027, new Date("2026-08-01"))).toEqual({
      kind: "grade",
      value: 12,
    });
  });
});
