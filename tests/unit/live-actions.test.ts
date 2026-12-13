import { describe, expect, it } from "vitest";
import {
  LIVE_ACTIONS,
  LIVE_SPORTS,
  atLimit,
  cardStatus,
  findAction,
  isLiveSport,
  type LiveSport,
} from "@/config/live-actions";

describe("the live action lists", () => {
  it("has a list for every live sport, with no duplicate keys", () => {
    for (const sport of LIVE_SPORTS) {
      const keys = LIVE_ACTIONS[sport].map((a) => a.key);
      expect(keys.length).toBeGreaterThan(0);
      expect(new Set(keys).size).toBe(keys.length);
    }
  });

  it("only treats real sports as live", () => {
    expect(isLiveSport("soccer")).toBe(true);
    expect(isLiveSport("basketball")).toBe(true);
    expect(isLiveSport("baseball")).toBe(false);
  });

  it("opens the shot placer for shots but not for free throws, assists or cards", () => {
    expect(findAction("soccer", "goal")?.asksLocation).toBe(true);
    expect(findAction("basketball", "pts2")?.asksLocation).toBe(true);
    expect(findAction("basketball", "miss")?.asksLocation).toBe(true);
    expect(findAction("basketball", "pts1")?.asksLocation).toBeFalsy();
    expect(findAction("soccer", "assist")?.asksLocation).toBeFalsy();
    expect(findAction("soccer", "yellow")?.asksLocation).toBeFalsy();
  });

  it("gives every sport except soccer an Eject button (soccer ejects with a red card)", () => {
    for (const sport of LIVE_SPORTS) {
      expect(findAction(sport, "eject") !== undefined).toBe(sport !== "soccer");
    }
  });

  it("returns nothing for a key the sport does not have", () => {
    expect(findAction("soccer", "flagrant")).toBeUndefined();
  });
});

describe("per-player limits", () => {
  it("stops soccer at 2 yellow cards and 1 red card", () => {
    expect(atLimit("soccer", { yellow: 1 }, "yellow")).toBe(false);
    expect(atLimit("soccer", { yellow: 2 }, "yellow")).toBe(true);
    expect(atLimit("soccer", { red: 1 }, "red")).toBe(true);
  });

  it("stops basketball at 5 fouls, 2 techs and 1 flagrant", () => {
    expect(atLimit("basketball", { foul: 4 }, "foul")).toBe(false);
    expect(atLimit("basketball", { foul: 5 }, "foul")).toBe(true);
    expect(atLimit("basketball", { tech: 2 }, "tech")).toBe(true);
    expect(atLimit("basketball", { flagrant: 1 }, "flagrant")).toBe(true);
  });

  it("limits Eject to one per player, and leaves unlimited actions alone", () => {
    expect(atLimit("ice_hockey", { eject: 1 }, "eject")).toBe(true);
    expect(atLimit("soccer", { goal: 50 }, "goal")).toBe(false);
  });
});

describe("cards and ejections (red means ejected in every sport)", () => {
  const cases: [LiveSport, Record<string, number>, "none" | "yellow" | "red"][] = [
    ["soccer", {}, "none"],
    ["soccer", { yellow: 1 }, "yellow"],
    ["soccer", { yellow: 2 }, "red"], // a second yellow ejects
    ["soccer", { red: 1 }, "red"],
    ["field_hockey", { yellow: 1 }, "yellow"],
    ["field_hockey", { green: 1 }, "none"], // green is a short suspension, not a ring
    ["field_hockey", { red: 1 }, "red"],
    ["field_hockey", { eject: 1 }, "red"],
    ["basketball", { tech: 1 }, "none"],
    ["basketball", { tech: 2 }, "red"],
    ["basketball", { flagrant: 1 }, "red"],
    ["basketball", { foul: 5 }, "none"], // fouled out is not ejected
    ["ice_hockey", { major: 1 }, "none"],
    ["ice_hockey", { eject: 1 }, "red"],
    ["lacrosse", { penalty: 3 }, "none"],
    ["lacrosse", { eject: 1 }, "red"],
  ];
  for (const [sport, counts, expected] of cases) {
    it(`${sport} ${JSON.stringify(counts)} -> ${expected}`, () => {
      expect(cardStatus(sport, counts)).toBe(expected);
    });
  }
});
