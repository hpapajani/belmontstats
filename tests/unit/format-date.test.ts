import { describe, expect, it } from "vitest";
import { formatDisplayDate } from "@/lib/game/format-date";

const now = new Date(2026, 10, 14);

describe("formatDisplayDate", () => {
  it("omits the year in the current year", () => {
    expect(formatDisplayDate("2026-11-09", now)).toBe("November 9th");
  });
  it("adds the year otherwise", () => {
    expect(formatDisplayDate("2025-10-01", now)).toBe("October 1st, 2025");
  });
  it("uses the right ordinals", () => {
    expect(formatDisplayDate("2026-03-02", now)).toBe("March 2nd");
    expect(formatDisplayDate("2026-03-03", now)).toBe("March 3rd");
    expect(formatDisplayDate("2026-03-11", now)).toBe("March 11th");
    expect(formatDisplayDate("2026-03-22", now)).toBe("March 22nd");
  });
  it("returns unparseable input unchanged", () => {
    expect(formatDisplayDate("TBD", now)).toBe("TBD");
  });
});

import { formatShortDate } from "@/lib/game/format-date";

describe("formatShortDate", () => {
  it("is m/d in the current year and m/d/yy otherwise", () => {
    expect(formatShortDate("2026-11-09", now)).toBe("11/9");
    expect(formatShortDate("2025-10-01", now)).toBe("10/1/25");
    expect(formatShortDate("2027-01-05", now)).toBe("1/5/27");
  });
});
