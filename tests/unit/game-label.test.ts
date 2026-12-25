import { describe, expect, it } from "vitest";
import { crewMessage, gameFullTitle, gameTitle, gameTitleWithDay, groupCode } from "@/lib/admin/game-label";
import { formatScore, formatStartTime, formatWhen, normalizeStartTime } from "@/lib/admin/format";

const g = { team: "Boys Soccer", opponent: "Weston (MA)", date: "2026-12-13", startTime: "16:00" };

describe("game labels", () => {
  it("names a game plainly and strips the home-state suffix", () => {
    expect(gameTitle(g)).toBe("Boys Soccer vs Weston");
    expect(gameTitleWithDay(g)).toBe("Boys Soccer vs Weston, Dec 13");
    expect(gameFullTitle(g)).toBe("Boys Soccer vs Weston · Sun Dec 13 · 4:00 PM");
  });
  it("names a meet by its event", () => {
    expect(gameTitle({ ...g, team: "Girls Track", eventName: "Middlesex Relays", opponent: "Middlesex Relays" })).toBe("Girls Track: Middlesex Relays");
  });
  it("builds the crew message with the link and the code", () => {
    const msg = crewMessage({ ...g, gameId: "abc" }, "482913", "https://x.test");
    expect(msg).toContain("https://x.test/entry/abc");
    expect(msg).toContain("482913");
    expect(msg).toContain("4:00 PM");
  });
  it("groups a code in threes", () => {
    expect(groupCode("482913")).toBe("482 913");
  });
});

describe("admin formatting", () => {
  it("scores read 72–64 with an en dash, or a dash when missing", () => {
    expect(formatScore(72, 64)).toBe("72–64");
    expect(formatScore(null, 3)).toBe("—");
  });
  it("one stored time format: 24-hour HH:MM", () => {
    expect(normalizeStartTime("3:30 PM")).toBe("15:30");
    expect(normalizeStartTime("12:05 am")).toBe("00:05");
    expect(normalizeStartTime("9:30")).toBe("09:30");
    expect(normalizeStartTime("")).toBeNull();
    expect(formatStartTime("15:30")).toBe("3:30 PM");
    expect(formatStartTime("3:30 PM")).toBe("3:30 PM");
  });
  it("formatWhen says Today / Yesterday / Tomorrow in school time", () => {
    const now = new Date("2026-12-14T01:00:00Z"); // 8 PM Dec 13 Eastern
    expect(formatWhen(new Date("2026-12-13T12:00:00Z"), now)).toBe("Today 7:00 AM");
    expect(formatWhen(new Date("2026-12-12T12:00:00Z"), now)).toBe("Yesterday 7:00 AM");
    expect(formatWhen(new Date("2026-12-14T12:00:00Z"), now)).toBe("Tomorrow 7:00 AM");
    expect(formatWhen(null, now)).toBe("Never");
  });
});
