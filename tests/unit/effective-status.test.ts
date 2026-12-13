import { describe, expect, it } from "vitest";
import {
  canEnterStats,
  getEffectiveGameStatus,
} from "@/lib/game/effective-status";

const PAST_DATE = "2020-01-01";
const FUTURE_DATE = "2099-01-01";

describe("getEffectiveGameStatus", () => {
  it("stays scheduled for a future game", () => {
    expect(getEffectiveGameStatus("scheduled", FUTURE_DATE, "soccer")).toBe(
      "scheduled",
    );
  });

  it("computes awaiting_stats for a past-date scheduled game on a normal crew-entry sport", () => {
    expect(getEffectiveGameStatus("scheduled", PAST_DATE, "soccer")).toBe(
      "awaiting_stats",
    );
  });

  it("computes no_data_available for a past-date scheduled game on an auto-synced sport", () => {
    expect(getEffectiveGameStatus("scheduled", PAST_DATE, "cross_country")).toBe(
      "no_data_available",
    );
    expect(getEffectiveGameStatus("scheduled", PAST_DATE, "cross_country")).toBe(
      "no_data_available",
    );
    expect(getEffectiveGameStatus("scheduled", PAST_DATE, "track")).toBe(
      "no_data_available",
    );
    expect(getEffectiveGameStatus("scheduled", PAST_DATE, "outdoor_track")).toBe(
      "no_data_available",
    );
  });

  // In V3, field hockey has been enabled as an enterable invasion sport — a
  // past-date scheduled game computes to awaiting_stats.
  it("computes awaiting_stats for a past-date scheduled field-hockey game", () => {
    expect(getEffectiveGameStatus("scheduled", PAST_DATE, "field_hockey")).toBe(
      "awaiting_stats",
    );
  });

  it("passes through stored final_score_only/stats_synced unchanged regardless of sport", () => {
    expect(
      getEffectiveGameStatus("final_score_only", PAST_DATE, "soccer"),
    ).toBe("final_score_only");
    expect(getEffectiveGameStatus("stats_synced", PAST_DATE, "cross_country")).toBe(
      "stats_synced",
    );
  });

  it("never regresses an already-submitted/corrected status", () => {
    expect(getEffectiveGameStatus("stats_submitted", PAST_DATE, "soccer")).toBe(
      "stats_submitted",
    );
    expect(getEffectiveGameStatus("corrected", PAST_DATE, "soccer")).toBe(
      "corrected",
    );
  });
});

describe("canEnterStats", () => {
  it("disallows entry for final_score_only and no_data_available on a normal sport", () => {
    expect(canEnterStats("final_score_only", "field_hockey")).toBe(false);
    expect(canEnterStats("no_data_available", "soccer")).toBe(false);
  });

  it("allows entry for every other status on a normal crew-entry sport", () => {
    expect(canEnterStats("scheduled", "soccer")).toBe(true);
    expect(canEnterStats("awaiting_stats", "soccer")).toBe(true);
    expect(canEnterStats("stats_submitted", "soccer")).toBe(true);
    expect(canEnterStats("corrected", "soccer")).toBe(true);
  });

  // T068 (US8, FR-031/FR-047): the 4 auto-synced sports never allow a
  // human's initial from-scratch entry — only the post-sync correction
  // path (stats_synced) is ever enterable.
  it("only allows entry for stats_synced on the 4 auto-synced sports", () => {
    for (const sport of ["cross_country", "track", "outdoor_track"] as const) {
      expect(canEnterStats("scheduled", sport)).toBe(false);
      expect(canEnterStats("awaiting_stats", sport)).toBe(false);
      expect(canEnterStats("no_data_available", sport)).toBe(false);
      expect(canEnterStats("stats_synced", sport)).toBe(true);
    }
  });
});

// "Today" must be the school's calendar day (Eastern), not the UTC day.
import { addDaysIso, todayIso } from "@/lib/game/effective-status";

describe("todayIso (school time zone)", () => {
  it("is still Dec 13 at 8 PM Eastern, even though UTC already says Dec 14", () => {
    expect(todayIso(new Date("2026-12-14T01:00:00Z"))).toBe("2026-12-13");
  });

  it("flips to the next day just after midnight Eastern, not before", () => {
    expect(todayIso(new Date("2026-12-14T04:59:00Z"))).toBe("2026-12-13");
    expect(todayIso(new Date("2026-12-14T05:00:00Z"))).toBe("2026-12-14");
  });

  it("handles daylight saving (EDT is UTC-4)", () => {
    expect(todayIso(new Date("2026-07-04T03:59:00Z"))).toBe("2026-07-03");
    expect(todayIso(new Date("2026-07-04T04:00:00Z"))).toBe("2026-07-04");
  });

  it("addDaysIso does calendar math across month and year ends", () => {
    expect(addDaysIso("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDaysIso("2026-03-01", -1)).toBe("2026-02-28");
  });
});
