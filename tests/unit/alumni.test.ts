import { describe, expect, it } from "vitest";
import { groupAlumniBySport, type AlumniHistoryRow } from "@/lib/db/alumni";

/** T023 — pure sport-grouping/filtering logic behind getAlumniBySport(). */
describe("groupAlumniBySport", () => {
  const today = new Date("2026-09-22");

  it("groups an alumnus's full team history under their sport", () => {
    const rows: AlumniHistoryRow[] = [
      {
        athleteId: "a1",
        firstName: "Jordan",
        lastName: "Lee",
        classYear: 2025, // graduated before today — alumni
        sport: "soccer",
        gender: "boys",
        seasonLabel: "Fall 2024",
      },
      {
        athleteId: "a1",
        firstName: "Jordan",
        lastName: "Lee",
        classYear: 2025,
        sport: "soccer",
        gender: "boys",
        seasonLabel: "Fall 2023",
      },
    ];
    const result = groupAlumniBySport(rows, today);
    expect(result.get("soccer")).toHaveLength(1);
    expect(result.get("soccer")?.[0]?.teams).toHaveLength(2);
  });

  it("excludes a still-current athlete (computeGrade returns a grade, not alumni)", () => {
    const rows: AlumniHistoryRow[] = [
      {
        athleteId: "a2",
        firstName: "Priya",
        lastName: "Sharma",
        classYear: 2028, // still enrolled
        sport: "cross_country",
        gender: "girls",
        seasonLabel: "Fall 2026",
      },
    ];
    const result = groupAlumniBySport(rows, today);
    expect(result.get("cross_country")).toBeUndefined();
  });

  it("excludes an athlete with no classYear (cannot confidently classify)", () => {
    const rows: AlumniHistoryRow[] = [
      {
        athleteId: "a3",
        firstName: "Sam",
        lastName: "Rivera",
        classYear: null,
        sport: "track",
        gender: "boys",
        seasonLabel: "Spring 2026",
      },
    ];
    const result = groupAlumniBySport(rows, today);
    expect(result.size).toBe(0);
  });

  it("groups different sports into separate map entries", () => {
    const rows: AlumniHistoryRow[] = [
      {
        athleteId: "a4",
        firstName: "Alex",
        lastName: "Kim",
        classYear: 2024,
        sport: "soccer",
        gender: "girls",
        seasonLabel: "Fall 2023",
      },
      {
        athleteId: "a5",
        firstName: "Morgan",
        lastName: "Diaz",
        classYear: 2023,
        sport: "tennis",
        gender: "boys",
        seasonLabel: "Winter 2022",
      },
    ];
    const result = groupAlumniBySport(rows, today);
    expect([...result.keys()].sort()).toEqual(["soccer", "tennis"]);
  });
});
