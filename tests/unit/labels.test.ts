import { describe, expect, it } from "vitest";
import {
  computeTeamRecord,
  formatDistance,
  formatDuration,
  formatOpponentName,
  formatStatValue,
  formatTeamRecord,
} from "@/lib/game/labels";

describe("formatOpponentName", () => {
  it("suppresses the home state's suffix", () => {
    expect(formatOpponentName("Weston (MA)")).toBe("Weston");
  });

  it("keeps an out-of-state suffix", () => {
    expect(formatOpponentName("Exeter (NH)")).toBe("Exeter (NH)");
  });

  it("is case-insensitive on the state code", () => {
    expect(formatOpponentName("Weston (ma)")).toBe("Weston");
  });

  it("leaves a name with no suffix unchanged", () => {
    expect(formatOpponentName("Weston")).toBe("Weston");
  });
});

describe("formatDuration", () => {
  it("formats a sub-minute time", () => {
    expect(formatDuration(45.67)).toBe("45.67");
  });

  it("formats a multi-minute time", () => {
    expect(formatDuration(1245.67)).toBe("20:45.67");
  });

  it("formats an hour-plus time", () => {
    expect(formatDuration(3725)).toBe("1:02:05.00");
  });

  it("pads sub-10 seconds with a leading zero", () => {
    expect(formatDuration(65)).toBe("1:05.00");
  });
});

describe("computeTeamRecord / formatTeamRecord", () => {
  it("counts wins, losses, ties and skips unplayed games", () => {
    const record = computeTeamRecord([
      { teamScore: 3, opponentScore: 1 },
      { teamScore: 0, opponentScore: 2 },
      { teamScore: 1, opponentScore: 1 },
      { teamScore: null, opponentScore: null },
    ]);
    expect(record).toEqual({ wins: 1, losses: 1, ties: 1 });
    expect(formatTeamRecord(record)).toBe("1-1-1");
  });

  it("omits ties when there are none", () => {
    const record = computeTeamRecord([
      { teamScore: 4, opponentScore: 0 },
      { teamScore: 2, opponentScore: 1 },
    ]);
    expect(formatTeamRecord(record)).toBe("2-0");
  });

  it("returns 0-0 when no games have scores", () => {
    expect(formatTeamRecord(computeTeamRecord([]))).toBe("0-0");
  });
});

describe("formatDistance", () => {
  it("shows feet and inches", () => {
    expect(formatDistance(21.5625)).toBe("21'6.75\"");
  });

  it("rounds to the nearest quarter inch", () => {
    expect(formatDistance(18.1)).toBe("18'1.25\"");
  });

  it("whole feet show 0 inches", () => {
    expect(formatDistance(6)).toBe("6'0\"");
  });

  it("handles zero correctly", () => {
    expect(formatDistance(0)).toBe("0'0\"");
  });

  it("rounds up when appropriate", () => {
    expect(formatDistance(15.996)).toBe("16'0\"");
  });
});

describe("formatStatValue", () => {
  it("formats time values via formatDuration", () => {
    expect(formatStatValue(65, "time")).toBe("1:05.00");
    expect(formatStatValue(45.67, "time")).toBe("45.67");
  });

  it("formats distance values via formatDistance", () => {
    expect(formatStatValue(21.5625, "distance")).toBe("21'6.75\"");
    expect(formatStatValue(18.1, "distance")).toBe("18'1.25\"");
  });

  it("defaults to distance formatting when resultType is omitted", () => {
    expect(formatStatValue(6)).toBe("6'0\"");
  });
});
