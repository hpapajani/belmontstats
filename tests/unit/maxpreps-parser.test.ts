import { readFileSync } from "fs";
import { describe, expect, it } from "vitest";
import { parseMaxPrepsSchedule } from "@/lib/scraper/maxpreps-source";

/**
 * Fixture captured from Belmont's real MaxPreps boys soccer 2025-26
 * schedule page (`__NEXT_DATA__` JSON only, page chrome stripped) —
 * Phase 9, 2026-09-10. This is the ground truth this parser is built
 * against; if MaxPreps changes its description-sentence wording, this
 * test is the canary.
 */
describe("parseMaxPrepsSchedule (real fixture)", () => {
  const html = readFileSync(
    "tests/fixtures/maxpreps-soccer-25-26.html",
    "utf-8",
  );
  const games = parseMaxPrepsSchedule(
    html,
    "https://www.maxpreps.com/ma/belmont/belmont-marauders/soccer/25-26/schedule/",
  );

  it("parses every contest that has a result sentence, skipping the rest", () => {
    // 23 total contests on the real page; 3 carry no description sentence
    // at all (verified against the raw JSON, not a parser bug).
    expect(games).toHaveLength(20);
  });

  it("parses a tie where Belmont is the sentence's subject", () => {
    const g = games.find((g) => g.date === "2025-08-22");
    expect(g).toMatchObject({
      opponent: "Boston Latin Academy (Dorchester, MA)",
      homeAway: "away",
      teamScore: 0,
      opponentScore: 0,
    });
  });

  it("inverts home/away and swaps score order when the OPPONENT is the sentence's subject", () => {
    // "On 8/28, the Weston varsity soccer team tied their away ... match
    // against Belmont (MA) by a score of 0-0." — Weston (subject) away
    // means Belmont was home.
    const g = games.find((g) => g.date === "2025-08-28");
    expect(g).toMatchObject({
      opponent: "Weston",
      homeAway: "home",
      teamScore: 0,
      opponentScore: 0,
    });
  });

  it("puts the winner's score first regardless of which side is the subject", () => {
    // "On 9/2, the Belmont varsity soccer team won their away conference
    // match against Melrose (MA) by a score of 3-0."
    const g = games.find((g) => g.date === "2025-09-02");
    expect(g).toMatchObject({
      opponent: "Melrose (MA)",
      homeAway: "away",
      teamScore: 3,
      opponentScore: 0,
    });
  });

  it("infers the correct calendar year from the season-suffixed URL for a fall-season date", () => {
    for (const g of games) {
      expect(g.date.startsWith("2025-")).toBe(true);
    }
  });

  it("derives a stable externalSourceId from MaxPreps's own contest guid", () => {
    const g = games.find((g) => g.date === "2025-08-22");
    expect(g?.externalSourceId).toBe(
      "maxpreps-f47065d6-b57e-40e4-9d11-bb1dfc19c00a",
    );
  });
});

describe("parseMaxPrepsSchedule (current/future season, no score yet)", () => {
  const html = readFileSync(
    "tests/fixtures/maxpreps-soccer-current.html",
    "utf-8",
  );
  // No season suffix on this URL (matches the ongoing sync's real
  // teamSourceUrl shape) — year must be inferred from today's date
  // instead of a URL segment.
  const games = parseMaxPrepsSchedule(
    html,
    "https://www.maxpreps.com/ma/belmont/belmont-marauders/soccer/schedule/",
  );

  it("parses a not-yet-played game with no score, inverting home/away when Belmont isn't the subject", () => {
    // "The Newton North varsity soccer team has an away non-conference
    // match @ Belmont (MA) on Saturday, September 19 @ 7p." — Newton
    // North (subject) away means Belmont is home.
    const g = games.find((g) => g.date === "2026-09-19");
    expect(g).toMatchObject({ opponent: "Newton North", homeAway: "home" });
    expect(g?.teamScore).toBeUndefined();
    expect(g?.opponentScore).toBeUndefined();
  });

  it("parses a not-yet-played game where Belmont is the subject", () => {
    // "The Belmont varsity soccer team has an away conference match @
    // Burlington (MA) on Tuesday, September 29 @ 4:15p."
    const g = games.find((g) => g.date === "2026-09-29");
    expect(g).toMatchObject({
      opponent: "Burlington (MA)",
      homeAway: "away",
    });
  });
});

/**
 * Real bug found at Gate 4's actual backfill run (2026-09-11): MaxPreps
 * uses sport-appropriate terminology throughout, not just "match" —
 * field hockey (and lacrosse/ice hockey/baseball/softball) use "game" in
 * both the description sentence and the contest detail URL path
 * (`/game/...`, not `/match/...`). The original regex/URL pattern only
 * matched "match", silently returning zero games for 5 of FR-012's 9
 * in-scope sports on the real backfill run before this fixture/test
 * caught it.
 */
describe("parseMaxPrepsSchedule (real fixture, 'game'-wording sport)", () => {
  const html = readFileSync(
    "tests/fixtures/maxpreps-field-hockey-25-26.html",
    "utf-8",
  );
  const games = parseMaxPrepsSchedule(
    html,
    "https://www.maxpreps.com/ma/belmont/belmont-marauders/field-hockey/25-26/schedule/",
  );

  it("parses every completed contest despite the sentence using 'game' instead of 'match'", () => {
    expect(games).toHaveLength(14);
  });

  it("parses a game where the opponent is the sentence's subject, inverting home/away and score order", () => {
    // "On 9/3, the Melrose varsity field hockey team lost their away
    // conference game against Belmont (MA) by a score of 9-0." — Melrose
    // (subject) away means Belmont home; Melrose lost, so the first
    // score (9) is the winner's (Belmont's).
    const g = games.find((g) => g.date === "2025-09-03");
    expect(g).toMatchObject({
      opponent: "Melrose",
      homeAway: "home",
      teamScore: 9,
      opponentScore: 0,
    });
  });
});

/**
 * Real bug found at the same Gate 4 run: a sport with literally no
 * schedule ever entered on MaxPreps (tennis, rugby) gets served a
 * different, older fallback page template with no __NEXT_DATA__ at all
 * — the original code treated this identically to a genuine parse
 * failure (throw, alert, log as broken) instead of "legitimately zero
 * games." Confirmed the fallback page's own copy ("Unfortunately
 * MaxPreps doesn't have any schedule data...") HTML-entity-encodes the
 * apostrophe (`doesn&#39;t`), which the first fix attempt (matching a
 * literal `doesn't` substring) would never have matched either.
 */
describe("parseMaxPrepsSchedule (real fixture, no-schedule-data fallback page)", () => {
  it("returns an empty array instead of throwing", () => {
    const html = readFileSync(
      "tests/fixtures/maxpreps-tennis-no-schedule-data.html",
      "utf-8",
    );
    const games = parseMaxPrepsSchedule(
      html,
      "https://www.maxpreps.com/ma/belmont/belmont-marauders/tennis/25-26/schedule/",
    );
    expect(games).toEqual([]);
  });

  it("still throws for a page that has neither __NEXT_DATA__ nor the no-schedule-data marker", () => {
    expect(() =>
      parseMaxPrepsSchedule("<html><body>Not Found</body></html>", "https://example.com/schedule/"),
    ).toThrow();
  });
});
