import { describe, expect, it } from "vitest";
import {
  compareEvents,
  findPrs,
  formatEventName,
  formatFeetInches,
} from "@/lib/game/marks";

describe("formatEventName", () => {
  it.each([
    ["100 Meter Dash", "100m"],
    ["100 Meters", "100m"],
    ["100m", "100m"],
    ["1600 Meter Run", "1600m"],
    ["110 Meter Hurdles", "110m Hurdles"],
    ["4x400 Relay", "4×400m Relay"],
    ["4x400 Meter Relay", "4×400m Relay"],
    ["Long Jump", "Long Jump"],
  ])("%s -> %s", (raw, expected) => {
    expect(formatEventName(raw)).toBe(expected);
  });
});

describe("formatFeetInches", () => {
  it.each([
    [21.5625, `21'6.75"`],
    [5.8333333, `5'10"`],
    [42.2917, `42'3.5"`],
    [19.3333, `19'4"`],
    [10, `10'0"`],
    [9.9999, `10'0"`], // rounding up carries into the next foot
  ])("%s ft -> %s", (feet, expected) => {
    expect(formatFeetInches(feet)).toBe(expected);
  });
});

describe("compareEvents", () => {
  it("orders runs, then relays, then field events", () => {
    const names = ["Long Jump", "4x400 Relay", "1600 Meter Run", "100 Meter Dash"];
    const types = { "Long Jump": "distance", "4x400 Relay": "time", "1600 Meter Run": "time", "100 Meter Dash": "time" } as const;
    const sorted = names
      .map((n) => ({ eventName: n, resultType: types[n as keyof typeof types] }))
      .sort(compareEvents)
      .map((e) => e.eventName);
    expect(sorted).toEqual(["100 Meter Dash", "1600 Meter Run", "4x400 Relay", "Long Jump"]);
  });
});

describe("findPrs", () => {
  const k = "a|100m";
  it("flags only marks that beat every earlier mark", () => {
    const prs = findPrs([
      { key: k, date: "2026-04-04", value: 11.5, resultType: "time" },
      { key: k, date: "2026-04-11", value: 11.2, resultType: "time" },
      { key: k, date: "2026-04-18", value: 11.3, resultType: "time" },
    ]);
    expect([...prs]).toEqual([1]); // first mark is not flagged; 11.3 is slower than 11.2
  });
  it("higher is better for distances", () => {
    const prs = findPrs([
      { key: "a|LJ", date: "2026-04-04", value: 20, resultType: "distance" },
      { key: "a|LJ", date: "2026-04-11", value: 21, resultType: "distance" },
    ]);
    expect([...prs]).toEqual([1]);
  });
});
