import { readFileSync } from "fs";
import { describe, expect, it } from "vitest";
import {
  parseScheduleResponse,
  parseMeetResultFiles,
  mergePerformances,
  parseTeamSourceUrl,
} from "@/lib/scraper/milesplit-source";
import type { ExternalStatResult } from "@/lib/scraper/types";

/**
 * Fixtures captured from Belmont's real MileSplit team (id 19194) —
 * Phase 10, 2026-09-10. This is the ground truth the parser is built
 * against; if MileSplit changes its API response shape, this test is
 * the canary.
 */
describe("parseTeamSourceUrl", () => {
  it("extracts the numeric team id from the configured team URL", () => {
    expect(
      parseTeamSourceUrl(
        "https://ma.milesplit.com/teams/19194-belmont-high-school",
      ).teamId,
    ).toBe("19194");
  });

  it("uses an explicit ?year= query param when present (the backfill's use case)", () => {
    expect(
      parseTeamSourceUrl(
        "https://ma.milesplit.com/teams/19194-belmont-high-school?year=2025",
      ).year,
    ).toBe(2025);
  });
});

describe("parseScheduleResponse (real fixture)", () => {
  const json = JSON.parse(
    readFileSync("tests/fixtures/milesplit-schedule-cc-2025.json", "utf-8"),
  );
  const meets = parseScheduleResponse(json);

  it("parses every meet in the season, flagging which have posted results", () => {
    expect(meets.length).toBeGreaterThan(0);
    expect(meets.some((m) => m.hasResults)).toBe(true);
  });

  it("includes the known real meet id with results", () => {
    expect(meets.find((m) => m.meetId === "705068")?.hasResults).toBe(true);
  });
});

describe("parseMeetResultFiles (real fixture)", () => {
  it("extracts every result file (one per division) from a meet's results page", () => {
    const html = readFileSync(
      "tests/fixtures/milesplit-meet-718765-results.html",
      "utf-8",
    );
    const files = parseMeetResultFiles(html);
    expect(files).toEqual([
      { id: 1244763, name: "Varsity Boys Results", isMeetPro: 0 },
      { id: 1244765, name: "Varsity Girls Results", isMeetPro: 0 },
    ]);
  });

  it("returns an empty list (not a throw) for a page with no meetResultFiles", () => {
    expect(
      parseMeetResultFiles("<html><body>nothing here</body></html>"),
    ).toEqual([]);
  });
});

describe("mergePerformances (real fixtures)", () => {
  it("filters to Belmont's own athletes and converts a time event's units to decimal seconds", () => {
    const json = JSON.parse(
      readFileSync(
        "tests/fixtures/milesplit-performances-705068-cc.json",
        "utf-8",
      ),
    );
    const byDate = new Map<string, ExternalStatResult>();
    mergePerformances(
      json,
      "2025-09-09",
      "ML-12 Wk 1: Belmont @ Stoneham",
      "F",
      byDate,
    );

    const result = byDate.get("2025-09-09");
    expect(result).toBeDefined();
    expect(result!.opponent).toBe("ML-12 Wk 1: Belmont @ Stoneham");

    const kira = result!.athleteResults.find(
      (r) => r.athleteName === "Kira Van Kelsted",
    );
    expect(kira).toMatchObject({
      eventName: "5000 Meter Run",
      resultType: "time",
      place: 1,
    });
    // "units": "1233000" (ms) → 1233 seconds.
    expect(kira!.resultValue).toBeCloseTo(1233, 3);

    // Stoneham's athletes were also in this file — must be excluded.
    expect(
      result!.athleteResults.some((r) => r.athleteName.includes("Stoneham")),
    ).toBe(false);
  });

  it("excludes the requested gender's own teammates when the wrong gender code is passed (regression: a 'boys' fetch previously pulled in every girls result at the same meet)", () => {
    const json = JSON.parse(
      readFileSync(
        "tests/fixtures/milesplit-performances-705068-cc.json",
        "utf-8",
      ),
    );
    const byDate = new Map<string, ExternalStatResult>();
    // This fixture is entirely girls (F) results — requesting "M" must
    // exclude every row, not just Stoneham's.
    mergePerformances(json, "2025-09-09", "Meet", "M", byDate);
    expect(byDate.get("2025-09-09")?.athleteResults ?? []).toHaveLength(0);
  });

  it("converts a field (distance) event's units to decimal feet, detected via the mark's dash format", () => {
    const json = JSON.parse(
      readFileSync(
        "tests/fixtures/milesplit-performances-718765-indoor.json",
        "utf-8",
      ),
    );
    const byDate = new Map<string, ExternalStatResult>();
    mergePerformances(
      json,
      "2025-12-16",
      "ML-12 Varsity Block #1",
      "M",
      byDate,
    );

    const result = byDate.get("2025-12-16");
    expect(result).toBeDefined();
    const highJump = result!.athleteResults.find(
      (r) => r.eventName === "High Jump",
    );
    expect(highJump).toBeDefined();
    expect(highJump!.resultType).toBe("distance");
    // Belmont's first High Jump result in this fixture has mark "5-10"
    // (units "70000" = 70 inches) == 5.8333... feet.
    expect(highJump!.resultValue).toBeCloseTo(5.8333, 3);
  });

  it("groups every event from every file into one ExternalStatResult per meet date", () => {
    const json = JSON.parse(
      readFileSync(
        "tests/fixtures/milesplit-performances-718765-indoor.json",
        "utf-8",
      ),
    );
    const byDate = new Map<string, ExternalStatResult>();
    mergePerformances(
      json,
      "2025-12-16",
      "ML-12 Varsity Block #1",
      "M",
      byDate,
    );
    expect(byDate.size).toBe(1); // one meet, one date, regardless of how many events/athletes
    const eventNames = new Set(
      byDate.get("2025-12-16")!.athleteResults.map((r) => r.eventName),
    );
    expect(eventNames.size).toBeGreaterThan(1); // real Belmont athletes across multiple events
  });
});
