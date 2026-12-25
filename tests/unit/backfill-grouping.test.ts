import { describe, expect, it } from "vitest";
import {
  findConfidentMatch,
  hasConsistentEvents,
  type CurrentRosterAthlete,
} from "@/lib/db/backfill-review";

/** T036 — pure grouping/inference logic behind listPendingAthletes()'s confidence split. */
describe("hasConsistentEvents", () => {
  it("treats a small, coherent event spread as consistent", () => {
    expect(hasConsistentEvents(["100m", "200m", "4x100m Relay"])).toBe(true);
  });

  it("treats a suspiciously wide event spread as inconsistent (likely two people merged)", () => {
    expect(
      hasConsistentEvents([
        "100m",
        "200m",
        "400m",
        "800m",
        "1600m",
        "3200m",
        "Shot Put",
        "High Jump",
      ]),
    ).toBe(false);
  });
});

describe("findConfidentMatch", () => {
  const roster: CurrentRosterAthlete[] = [
    {
      athleteId: "a-priya",
      firstName: "Priya",
      lastName: "Sharma",
      classYear: 2027,
    },
    {
      athleteId: "a-jordan",
      firstName: "Jordan",
      lastName: "Lee",
      classYear: 2028,
    },
  ];
  const rosterIndex = new Map([["cross_country::girls", roster]]);

  it("matches an exact name on the current roster, returning that athlete's own id (looks-fine case)", () => {
    expect(
      findConfidentMatch("Priya Sharma", rosterIndex, "cross_country", "girls"),
    ).toEqual({ athleteId: "a-priya", classYear: 2027 });
  });

  it("matches a near-miss typo within the tunable edit-distance threshold", () => {
    expect(
      findConfidentMatch("Priya Sharm", rosterIndex, "cross_country", "girls"),
    ).toEqual({ athleteId: "a-priya", classYear: 2027 });
  });

  it("returns null for a name with no roster match (needs-review case)", () => {
    expect(
      findConfidentMatch("Someone Else", rosterIndex, "cross_country", "girls"),
    ).toBeNull();
  });

  it("returns null when the sport/gender bucket has no current roster at all", () => {
    expect(
      findConfidentMatch("Priya Sharma", rosterIndex, "track", "boys"),
    ).toBeNull();
  });

  it("returns null on an ambiguous match (2+ roster athletes within threshold)", () => {
    const ambiguousRoster: CurrentRosterAthlete[] = [
      {
        athleteId: "a-sam1",
        firstName: "Sam",
        lastName: "Lee",
        classYear: 2027,
      },
      {
        athleteId: "a-sam2",
        firstName: "Sam",
        lastName: "Lea",
        classYear: 2028,
      },
    ];
    const index = new Map([["track::boys", ambiguousRoster]]);
    expect(findConfidentMatch("Sam Lee", index, "track", "boys")).toBeNull();
  });

  it("returns null when the single matched athlete has no classYear yet (legacy, not-yet-migrated)", () => {
    const unmigratedRoster: CurrentRosterAthlete[] = [
      {
        athleteId: "a-priya2",
        firstName: "Priya",
        lastName: "Sharma",
        classYear: null,
      },
    ];
    const index = new Map([["cross_country::girls", unmigratedRoster]]);
    expect(
      findConfidentMatch("Priya Sharma", index, "cross_country", "girls"),
    ).toBeNull();
  });
});
