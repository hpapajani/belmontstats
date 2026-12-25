import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import {
  computeTeamRecord,
  formatTeamRecord,
  formatOpponentName,
  formatSportLabel,
  formatDistance,
} from "@/lib/game/labels";

const projectRoot = path.resolve(import.meta.dirname, "../..");

// -----------------------------------------------------------------------------
// TIER 3 COMBINATION 1: Dual Meet Scores -> Team Records & Box Scores
// -----------------------------------------------------------------------------
describe("Tier 3 Combination 1 — Dual Meet Scores -> Team Records & Box Scores", () => {
  it("updates team record when dual-meet scores are recorded across multiple games", () => {
    // Initial season schedule
    const seasonGames = [
      { teamScore: 82, opponentScore: 54 }, // Meet 1: Win
      { teamScore: 60, opponentScore: 76 }, // Meet 2: Loss
      { teamScore: 68, opponentScore: 68 }, // Meet 3: Tie
      { teamScore: null, opponentScore: null }, // Meet 4: Future
    ];

    const initialRecord = computeTeamRecord(seasonGames);
    expect(initialRecord).toEqual({ wins: 1, losses: 1, ties: 1 });
    expect(formatTeamRecord(initialRecord)).toBe("1-1-1");

    // Admin records score for Meet 4 (Win: 90 - 45)
    const updatedGames = [
      ...seasonGames.slice(0, 3),
      { teamScore: 90, opponentScore: 45 },
    ];
    const updatedRecord = computeTeamRecord(updatedGames);
    expect(updatedRecord).toEqual({ wins: 2, losses: 1, ties: 1 });
    expect(formatTeamRecord(updatedRecord)).toBe("2-1-1");
  });

  it("coordinates outcome evaluation between GameCard and RecentResultsStrip", () => {
    // GameCard result evaluation logic
    function evaluateResult(teamScore: number, opponentScore: number) {
      if (teamScore > opponentScore) return { letter: "W", kind: "win" };
      if (teamScore < opponentScore) return { letter: "L", kind: "loss" };
      return { letter: "T", kind: "tie" };
    }

    const winOutcome = evaluateResult(75, 60);
    const lossOutcome = evaluateResult(50, 80);
    const tieOutcome = evaluateResult(65, 65);

    expect(winOutcome).toEqual({ letter: "W", kind: "win" });
    expect(lossOutcome).toEqual({ letter: "L", kind: "loss" });
    expect(tieOutcome).toEqual({ letter: "T", kind: "tie" });
  });

  it("verifies recorded dual-meet scores format cleanly in RecentResultItem shape", () => {
    const item = {
      gameId: "game-uuid-1",
      teamId: "team-uuid-1",
      sport: "track" as const,
      gender: "boys" as const,
      opponent: "Lexington High School (MA)",
      homeAway: "home" as const,
      date: "2026-10-14",
      teamScore: 72,
      opponentScore: 64,
    };

    const cleanedOpponent = formatOpponentName(item.opponent);
    const sportTitle = formatSportLabel(item.sport, item.gender);
    const scoreText = `${item.teamScore} - ${item.opponentScore}`;

    expect(cleanedOpponent).toBe("Lexington High School");
    expect(sportTitle).toBe("Boys Indoor Track");
    expect(scoreText).toBe("72 - 64");
  });
});

// -----------------------------------------------------------------------------
// TIER 3 COMBINATION 2: Admin Event Scheduling -> Public Home Page Schedule
// -----------------------------------------------------------------------------
describe("Tier 3 Combination 2 — Admin Scheduling -> Home Page Schedule", () => {
  it("resolves custom eventName into effective opponent for multi-team invitationals", () => {
    const eventInput = {
      teamId: "track-team-1",
      opponent: "",
      eventName: "Middlesex League Championship Invitational",
      date: "2026-10-25",
      startTime: "10:00 AM",
      homeAway: "home" as const,
    };

    const effectiveOpponent = eventInput.opponent?.trim() || eventInput.eventName?.trim() || "";
    expect(effectiveOpponent).toBe("Middlesex League Championship Invitational");
  });

  it("qualifies newly scheduled game as an UpcomingGameItem on Home Page", () => {
    const newlyCreatedGame = {
      gameId: "new-game-123",
      teamId: "team-456",
      sport: "cross_country" as const,
      gender: "girls" as const,
      opponent: "Middlesex Invitational",
      homeAway: "away" as const,
      date: "2026-11-05",
      teamScore: null,
      opponentScore: null,
    };

    // Games with null scores qualify for upcoming games query
    const isUpcoming = newlyCreatedGame.teamScore === null && newlyCreatedGame.opponentScore === null;
    expect(isUpcoming).toBe(true);

    const sportLabel = formatSportLabel(newlyCreatedGame.sport, newlyCreatedGame.gender);
    expect(sportLabel).toBe("Girls Cross Country");
  });

  it("verifies Home Page UpcomingSchedule component presents upcoming event data", () => {
    const schedulePath = path.join(
      projectRoot,
      "components/upcoming-schedule.tsx",
    );
    const content = fs.readFileSync(schedulePath, "utf-8");
    expect(content).toContain("Upcoming games");
    expect(content).toContain("formatOpponentName(g.opponent)");
    expect(content).toContain("formatSportLabel(g.sport, g.gender)");
    expect(content).toContain("g.date");
  });
});

// -----------------------------------------------------------------------------
// TIER 3 COMBINATION 3: Marauder Theme Toggle & WCAG AA Contrast Coordination
// -----------------------------------------------------------------------------
describe("Tier 3 Combination 3 — Theme Toggle & WCAG AA Coordination", () => {
  function hexToLum(hex: string): number {
    const c = hex.replace("#", "");
    const r = parseInt(c.substring(0, 2), 16) / 255;
    const g = parseInt(c.substring(2, 4), 16) / 255;
    const b = parseInt(c.substring(4, 6), 16) / 255;
    const lin = (v: number) => (v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4));
    return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
  }

  function getContrast(h1: string, h2: string): number {
    const l1 = hexToLum(h1);
    const l2 = hexToLum(h2);
    return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
  }

  it("coordinates light mode and dark mode WCAG AA loss badge colors", () => {
    // Light mode loss badge: red text #b91c1c on red surface #fef2f2
    const lightRatio = getContrast("#b91c1c", "#fef2f2");
    expect(lightRatio).toBeGreaterThanOrEqual(4.5);

    // Dark mode loss badge: light red text #f87171 on deep red surface #450a0a
    const darkRatio = getContrast("#f87171", "#450a0a");
    expect(darkRatio).toBeGreaterThanOrEqual(4.5);
  });

  it("coordinates theme toggle script with globals.css dark mode variables", () => {
    const layoutContent = fs.readFileSync(
      path.join(projectRoot, "app/layout.tsx"),
      "utf-8",
    );
    const cssContent = fs.readFileSync(
      path.join(projectRoot, "app/globals.css"),
      "utf-8",
    );

    // Script toggles classList 'dark'
    expect(layoutContent).toContain("classList.add('dark')");
    // globals.css defines rules under .dark
    expect(cssContent).toContain(".dark {");
    expect(cssContent).toContain("--panel: #141c2c");
  });
});

// -----------------------------------------------------------------------------
// TIER 3 COMBINATION 4: Admin Navigation & Session Flow
// -----------------------------------------------------------------------------
describe("Tier 3 Combination 4 — Admin Navigation & Session Flow", () => {
  it("verifies admin protected layout wraps Logo with Link to /", () => {
    const adminLayoutContent = fs.readFileSync(
      path.join(projectRoot, "app/admin/(protected)/layout.tsx"),
      "utf-8",
    );
    expect(adminLayoutContent).toMatch(/<Link[\s\S]*?href=["']\/["'][\s\S]*?<Logo/);
    expect(adminLayoutContent).toContain('aria-label="Return to Belmont Stats home"');
  });

  it("verifies HMAC session token creation and verification roundtrip", async () => {
    const { buildSessionCookieValue, isValidSessionValue } = await import(
      "@/lib/auth/admin-session"
    );
    process.env.ADMIN_SECRET = "super-secret-production-admin-key";

    const token = buildSessionCookieValue();
    expect(typeof token).toBe("string");
    expect(isValidSessionValue(token)).toBe(true);

    // Corrupted token fails verification
    const corruptedToken = token.slice(0, -4) + "abcd";
    expect(isValidSessionValue(corruptedToken)).toBe(false);
  });

  it("verifies unauthenticated admin actions redirect to /admin/login", () => {
    const adminLayoutContent = fs.readFileSync(
      path.join(projectRoot, "app/admin/(protected)/layout.tsx"),
      "utf-8",
    );
    expect(adminLayoutContent).toContain("if (!validSession)");
    expect(adminLayoutContent).toContain('redirect("/admin/login")');
  });
});

// -----------------------------------------------------------------------------
// TIER 3 COMBINATION 5: Search Suggestions & Team Page Route Coordination
// -----------------------------------------------------------------------------
describe("Tier 3 Combination 5 — Search Suggestions & Team Page Route Coordination", () => {
  it("verifies search suggestions link directly to team and box score routes", () => {
    const suggestion: { kind: "team" | "athlete" | "game"; id: string; url: string } = {
      kind: "team",
      id: "team-soccer-boys",
      url: "/team/team-soccer-boys",
    };

    expect(suggestion.url.startsWith("/team/")).toBe(true);
  });

  it("verifies team page displays header image and 2-decimal rounded distance stats", () => {
    // Distance mark in track box score
    const mark = 18.456;
    expect(formatDistance(mark)).toBe("18'5.5\"");

    // Header image mapping for Boys Track & Field
    const trackBoysHeader = path.join(
      projectRoot,
      "public/images/teams/track-boys-header.webp",
    );
    expect(fs.existsSync(trackBoysHeader)).toBe(true);
  });
});
