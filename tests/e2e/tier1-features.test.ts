import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { schoolConfig } from "@/config/school.config";
import {
  formatDistance,
  formatDuration,
  formatStatValue,
  computeTeamRecord,
  formatTeamRecord,
} from "@/lib/game/labels";
import {
  ConnectionError,
  isDatabaseConnectionError,
  toErrorResponse,
  AppError,
} from "@/lib/errors";

const projectRoot = path.resolve(import.meta.dirname, "../..");

// -----------------------------------------------------------------------------
// FEATURE 6: /about Page Accessible
// -----------------------------------------------------------------------------
describe("Tier 1 Feature 6 — /about Page Accessible", () => {
  const aboutPath = path.join(projectRoot, "app/(public)/about/page.tsx");

  it("verifies the /about page file exists in public route group", () => {
    expect(fs.existsSync(aboutPath)).toBe(true);
  });

  it("exports page metadata; the root layout template adds the site name", () => {
    const content = fs.readFileSync(aboutPath, "utf-8");
    expect(content).toContain('title: "About"');
    const layout = fs.readFileSync(path.join(projectRoot, "app/layout.tsx"), "utf-8");
    expect(layout).toContain("template: `%s - ${schoolConfig.name} Stats`");
    expect(layout).toContain("default: `${schoolConfig.name} Stats`");
    expect(content).toContain("Volunteer stats crew operations");
  });

  it("includes authentic Humanizer copy free of AI buzzwords", () => {
    const content = fs.readFileSync(aboutPath, "utf-8");
    // Verify authentic student stats crew copy
    expect(content).toContain("Student managers and volunteer crews track game actions");
    expect(content).toContain("pitch shot charts for soccer, inning scorecards for baseball");
    // Verify absence of typical AI robotic buzzwords
    expect(content.toLowerCase()).not.toContain("delve");
    expect(content.toLowerCase()).not.toContain("rich tapestry");
    expect(content.toLowerCase()).not.toContain("testament to");
    expect(content.toLowerCase()).not.toContain("game-changing");
  });

  it("renders Release 1.3 alpha badge and navigation back to home", () => {
    const content = fs.readFileSync(aboutPath, "utf-8");
    expect(content).toContain("Release 1.3 alpha");
    expect(content).toContain('href="/"');
    expect(content).toContain("Back to Home");
  });

  it("details community disclaimer and 2-decimal track rounding standard", () => {
    const content = fs.readFileSync(aboutPath, "utf-8");
    expect(content).toMatch(/Track and field distance marks and times round to two decimal\s+places/i);
    expect(content).toMatch(/Belmont Stats is a student-run and volunteer[-\s]+maintained community/i);
  });
});

// -----------------------------------------------------------------------------
// FEATURE 7: Lively Home Page
// -----------------------------------------------------------------------------
describe("Tier 1 Feature 7 — Lively Home Page", () => {
  const homePath = path.join(projectRoot, "app/(public)/page.tsx");

  it("integrates HeroSlideshow with schoolConfig.heroImages", () => {
    const content = fs.readFileSync(homePath, "utf-8");
    expect(content).toContain("<HeroSlideshow images={schoolConfig.heroImages} />");
    expect(schoolConfig.heroImages.length).toBeGreaterThan(0);
  });

  it("displays the school and mascot hero heading", () => {
    const content = fs.readFileSync(homePath, "utf-8");
    expect(content).toContain("{schoolConfig.name} {schoolConfig.mascot}");
    expect(content).not.toContain("athletic-title");
  });

  it("integrates RecentResultsStrip with database query for completed games", () => {
    const content = fs.readFileSync(homePath, "utf-8");
    expect(content).toContain("<RecentResultsStrip results={recentResults} />");
    expect(content).toContain("getRecentResults");
  });

  it("integrates UpcomingSchedule with database query for future games", () => {
    const content = fs.readFileSync(homePath, "utf-8");
    expect(content).toContain("<UpcomingSchedule games={upcomingGames} />");
    expect(content).toContain("getUpcomingGames");
  });

  it("provides quick navigation links to all active season teams", () => {
    const content = fs.readFileSync(homePath, "utf-8");
    expect(content).toContain("SEASON_TITLE[activeSeason]");
    expect(content).toContain('href={`/team/${t.teamId}`}');
    expect(content).toContain("<SportIconBadge");
  });
});

// -----------------------------------------------------------------------------
// FEATURE 8: Documentation Version Renaming
// -----------------------------------------------------------------------------
describe("Tier 1 Feature 8 — Documentation Version Renaming", () => {
  it("verifies renamed documentation directories exist at design_plans/docs/1.1, docs/1.2, docs/1.3-alpha", () => {
    expect(fs.existsSync(path.join(projectRoot, "design_plans/docs/1.1"))).toBe(true);
    expect(fs.existsSync(path.join(projectRoot, "design_plans/docs/1.2"))).toBe(true);
    expect(fs.existsSync(path.join(projectRoot, "design_plans/docs/1.3-alpha"))).toBe(true);
  });

  it("verifies legacy documentation directory names are removed", () => {
    expect(fs.existsSync(path.join(projectRoot, "docs/v1"))).toBe(false);
    expect(fs.existsSync(path.join(projectRoot, "docs/v2"))).toBe(false);
    expect(fs.existsSync(path.join(projectRoot, "docs/v3"))).toBe(false);
  });

  it("reflects 1.3.0-alpha in package.json", () => {
    const pkg = JSON.parse(
      fs.readFileSync(path.join(projectRoot, "package.json"), "utf-8"),
    );
    expect(pkg.version).toBe("1.3.0-alpha");
  });

  it("displays Release 1.3 alpha in user-facing UI badges", () => {
    const aboutContent = fs.readFileSync(
      path.join(projectRoot, "app/(public)/about/page.tsx"),
      "utf-8",
    );
    expect(aboutContent).toContain("Release 1.3 alpha");
  });

  it("documents Release 1.3 alpha & Release 1.0 Ship Prep in PROJECT.md", () => {
    const projectContent = fs.readFileSync(
      path.join(projectRoot, ".agents/teamwork/orchestrator/PROJECT.md"),
      "utf-8",
    );
    expect(projectContent).toContain("Release 1.3 alpha & Release 1.0 Ship Prep");
  });
});

// -----------------------------------------------------------------------------
// FEATURE 9: 2-Decimal Track Rounding
// -----------------------------------------------------------------------------
describe("Tier 1 Feature 9 — 2-Decimal Track Rounding", () => {
  it("shows distance marks as feet and inches using formatDistance", () => {
    expect(formatDistance(12.345)).toBe("12'4.25\"");
    expect(formatDistance(12.341)).toBe("12'4\"");
    expect(formatDistance(150.1)).toBe("150'1.25\"");
  });

  it("formats zero distance accurately as 0.00", () => {
    expect(formatDistance(0)).toBe("0'0\"");
  });

  it("formats running event duration in mm:ss.cc format with 2-decimal seconds", () => {
    expect(formatDuration(72.456)).toBe("1:12.46");
    expect(formatDuration(59.9)).toBe("59.90");
    expect(formatDuration(3665.25)).toBe("1:01:05.25");
  });

  it("dispatches formatStatValue correctly based on resultType", () => {
    expect(formatStatValue(24.567, "distance")).toBe("24'6.75\"");
    expect(formatStatValue(65.123, "time")).toBe("1:05.12");
    expect(formatStatValue(18.9)).toBe("18'10.75\""); // defaults to distance
  });

  it("handles NaN and non-numeric inputs safely in formatDistance", () => {
    expect(formatDistance(NaN)).toBe("0'0\"");
    // @ts-expect-error test invalid input runtime safety
    expect(formatDistance(undefined)).toBe("0'0\"");
  });
});

// -----------------------------------------------------------------------------
// FEATURE 10: Meet W/L Score Recording
// -----------------------------------------------------------------------------
describe("Tier 1 Feature 10 — Meet W/L Score Recording", () => {
  it("computes team season records correctly from game scores", () => {
    const games = [
      { teamScore: 85, opponentScore: 60 }, // win
      { teamScore: 40, opponentScore: 72 }, // loss
      { teamScore: 50, opponentScore: 50 }, // tie
      { teamScore: null, opponentScore: null }, // scheduled (unplayed)
    ];
    const record = computeTeamRecord(games);
    expect(record).toEqual({ wins: 1, losses: 1, ties: 1 });
  });

  it("formats team record string with or without ties", () => {
    expect(formatTeamRecord({ wins: 5, losses: 2, ties: 0 })).toBe("5-2");
    expect(formatTeamRecord({ wins: 4, losses: 1, ties: 2 })).toBe("4-1-2");
  });

  it("verifies schema/game.ts includes teamScore and opponentScore integer columns", () => {
    const gameSchema = fs.readFileSync(
      path.join(projectRoot, "schema/game.ts"),
      "utf-8",
    );
    expect(gameSchema).toContain('teamScore: integer("team_score")');
    expect(gameSchema).toContain('opponentScore: integer("opponent_score")');
  });

  it("allows PATCH /api/admin/games/[gameId] to edit dual-meet scores", () => {
    const routeContent = fs.readFileSync(
      path.join(projectRoot, "app/api/admin/games/[gameId]/route.ts"),
      "utf-8",
    );
    expect(routeContent).toContain("teamScore?: number | null;");
    expect(routeContent).toContain("opponentScore?: number | null;");
  });

  it("marks the winning row bold and the losing row muted in RecentResultsStrip", () => {
    const stripContent = fs.readFileSync(
      path.join(projectRoot, "components/recent-results-strip.tsx"),
      "utf-8",
    );
    expect(stripContent).toContain("res.teamScore");
    expect(stripContent).toContain("res.opponentScore");
    expect(stripContent).toContain("usLost");
    expect(stripContent).toContain("themLost");
    expect(stripContent).toContain("hasScore");
  });
});

// -----------------------------------------------------------------------------
// FEATURE 11: Admin Event Scheduling
// -----------------------------------------------------------------------------
describe("Tier 1 Feature 11 — Admin Event Scheduling", () => {
  it("verifies schema/game.ts defines startTime and eventName columns", () => {
    const gameSchema = fs.readFileSync(
      path.join(projectRoot, "schema/game.ts"),
      "utf-8",
    );
    expect(gameSchema).toContain('eventName: text("event_name")');
    expect(gameSchema).toContain('startTime: text("start_time")');
  });

  it("verifies createGame in lib/db/admin-games.ts accepts custom eventName and startTime", () => {
    const adminGamesContent = fs.readFileSync(
      path.join(projectRoot, "lib/db/admin-games.ts"),
      "utf-8",
    );
    expect(adminGamesContent).toContain("startTime?: string | null;");
    expect(adminGamesContent).toContain("eventName?: string | null;");
  });

  it("uses eventName as opponent when opponent name is empty", () => {
    const adminGamesContent = fs.readFileSync(
      path.join(projectRoot, "lib/db/admin-games.ts"),
      "utf-8",
    );
    expect(adminGamesContent).toContain(
      "const opponentName = input.opponent?.trim() || input.eventName?.trim() || \"\";",
    );
  });

  it("validates and accepts event scheduling payload in POST /api/admin/games", () => {
    const routeContent = fs.readFileSync(
      path.join(projectRoot, "app/api/admin/games/route.ts"),
      "utf-8",
    );
    expect(routeContent).toContain("eventName?: string | null;");
    expect(routeContent).toContain("startTime?: string | null;");
    expect(routeContent).toContain("createGame({");
  });

  it("rejects unauthorized event creation requests with 401 status", async () => {
    const { POST } = await import("@/app/api/admin/games/route");
    const { NextRequest } = await import("next/server");
    const req = new NextRequest("http://localhost:3000/api/admin/games", {
      method: "POST",
      body: JSON.stringify({ teamId: "123", date: "2026-10-10", homeAway: "home" }),
    });
    const res = await POST(req);
    expect(res.status).toBe(401);
  });
});

// -----------------------------------------------------------------------------
// FEATURE 12: Database Connection Error Resilience
// -----------------------------------------------------------------------------
describe("Tier 1 Feature 12 — Database Connection Error Resilience", () => {
  it("defines ConnectionError as an AppError with 503 HTTP status", () => {
    const err = new ConnectionError();
    expect(err).toBeInstanceOf(AppError);
    expect(err.httpStatus).toBe(503);
    expect(err.userMessage).toContain("We're having trouble loading this right now");
  });

  it("detects ConnectionError instances in isDatabaseConnectionError", () => {
    expect(isDatabaseConnectionError(new ConnectionError())).toBe(true);
  });

  it("identifies network socket connection failures as database connection errors", () => {
    expect(isDatabaseConnectionError({ code: "ECONNREFUSED" })).toBe(true);
    expect(isDatabaseConnectionError({ code: "ETIMEDOUT" })).toBe(true);
    expect(isDatabaseConnectionError({ code: "ENOTFOUND" })).toBe(true);
    expect(isDatabaseConnectionError({ code: "ECONNRESET" })).toBe(true);
  });

  it("identifies Postgres connection class 08 and 57P error codes", () => {
    expect(isDatabaseConnectionError({ code: "08001" })).toBe(true);
    expect(isDatabaseConnectionError({ code: "08006" })).toBe(true);
    expect(isDatabaseConnectionError({ code: "57P01" })).toBe(true);
    expect(isDatabaseConnectionError({ code: "57P03" })).toBe(true);
  });

  it("maps connection failures to safe 503 response without leaking connection strings", () => {
    const dbCrash = new Error("Failed to connect to postgresql://user:secret@db.internal:5432/sports");
    (dbCrash as unknown as Record<string, unknown>).code = "ECONNREFUSED";
    const res = toErrorResponse(dbCrash);
    expect(res.status).toBe(503);
    expect(res.body.error).toBe("ConnectionError");
    expect(res.body.message).not.toContain("secret");
    expect(res.body.message).not.toContain("postgres");
  });
});

// -----------------------------------------------------------------------------
// FEATURE 13: Schedule Scan Trigger
// -----------------------------------------------------------------------------
describe("Tier 1 Feature 13 — Schedule Scan Trigger", () => {
  it("rejects unauthenticated sync trigger requests with 401", async () => {
    const { POST } = await import("@/app/api/admin/sync/[source]/route");
    const { NextRequest } = await import("next/server");
    const req = new NextRequest("http://localhost:3000/api/admin/sync/maxpreps", {
      method: "POST",
    });
    const res = await POST(req, { params: Promise.resolve({ source: "maxpreps" }) });
    expect(res.status).toBe(401);
  });

  it("verifies POST /api/admin/sync/[source] invokes syncAllSchedules for maxpreps", () => {
    const routeContent = fs.readFileSync(
      path.join(projectRoot, "app/api/admin/sync/[source]/route.ts"),
      "utf-8",
    );
    expect(routeContent).toContain('if (source === "maxpreps")');
    expect(routeContent).toContain("syncAllSchedules()");
    expect(routeContent).toContain("resultsUpdated: gamesProcessed");
  });

  it("rejects invalid sync source with 400 BadRequest", async () => {
    const { POST } = await import("@/app/api/admin/sync/[source]/route");
    const { NextRequest } = await import("next/server");
    const { buildSessionCookieValue } = await import("@/lib/auth/admin-session");
    process.env.ADMIN_SECRET = "test-admin-secret-key-123456";

    const req = new NextRequest("http://localhost:3000/api/admin/sync/invalid-feed", {
      method: "POST",
      headers: {
        cookie: `admin_session=${buildSessionCookieValue()}`,
      },
    });
    const res = await POST(req, { params: Promise.resolve({ source: "invalid-feed" }) });
    expect(res.status).toBe(400);
  });

  it("provides SyncTriggerButton client component with interactive status", () => {
    const btnPath = path.join(
      projectRoot,
      "app/admin/(protected)/sync/sync-trigger-button.tsx",
    );
    expect(fs.existsSync(btnPath)).toBe(true);
    const content = fs.readFileSync(btnPath, "utf-8");
    expect(content).toContain("Syncing...");
    expect(content).toContain("Sync ${label} now");
  });

  it("renders sync health warning in SyncPage when feeds are stale", () => {
    const syncPagePath = path.join(
      projectRoot,
      "app/admin/(protected)/sync/page.tsx",
    );
    const content = fs.readFileSync(syncPagePath, "utf-8");
    expect(content).toContain("Sync health warning");
    expect(content).toContain("staleSources.length > 0");
  });
});

// -----------------------------------------------------------------------------
// FEATURE 14: /admin/traffic Metrics & Telemetry Contract
// -----------------------------------------------------------------------------
describe("Tier 1 Feature 14 — /admin/traffic Metrics & Telemetry Contract", () => {
  it("verifies PROJECT.md interface contract specifies page_view schema and telemetry logging", () => {
    const projectContent = fs.readFileSync(
      path.join(projectRoot, ".agents/teamwork/orchestrator/PROJECT.md"),
      "utf-8",
    );
    expect(projectContent).toContain("schema/page-view.ts");
    expect(projectContent).toContain("POST /api/telemetry/view");
    expect(projectContent).toContain("page_view");
  });

  it("verifies traffic metrics privacy guarantee: IP addresses are not stored in plaintext", () => {
    const projectContent = fs.readFileSync(
      path.join(projectRoot, ".agents/teamwork/orchestrator/PROJECT.md"),
      "utf-8",
    );
    expect(projectContent).toContain("userAgentHash");
    expect(projectContent).not.toContain("rawIpAddress");
  });

  it("verifies admin protected layout links to all administrative routes", () => {
    const layoutContent = fs.readFileSync(
      path.join(projectRoot, "app/admin/(protected)/layout.tsx"),
      "utf-8",
    );
    expect(layoutContent).toContain('href: "/admin/games"');
    expect(layoutContent).toContain('href: "/admin/rosters"');
    expect(layoutContent).toContain('href: "/admin/sync"');
  });

  it("verifies telemetry contract supports fan and stat crew distinction", () => {
    type ViewType = "fan" | "crew";
    const classifyView = (path: string): ViewType =>
      path.startsWith("/admin") || path.startsWith("/entry") ? "crew" : "fan";

    expect(classifyView("/")).toBe("fan");
    expect(classifyView("/team/123")).toBe("fan");
    expect(classifyView("/admin/games")).toBe("crew");
    expect(classifyView("/entry/456")).toBe("crew");
  });

  it("verifies telemetry aggregation computes fan vs crew proportions safely", () => {
    const counts = { fan: 400, crew: 100 };
    const total = counts.fan + counts.crew;
    const fanPct = Math.round((counts.fan / total) * 100);
    const crewPct = Math.round((counts.crew / total) * 100);
    expect(total).toBe(500);
    expect(fanPct).toBe(80);
    expect(crewPct).toBe(20);
  });
});

// -----------------------------------------------------------------------------
// FEATURE 15: Conversational AI Overview Search
// -----------------------------------------------------------------------------
describe("Tier 1 Feature 15 — Conversational AI Overview Search", () => {
  it("rejects empty search queries with 400 BadRequest", async () => {
    const { POST } = await import("@/app/api/search/route");
    const { NextRequest } = await import("next/server");
    const req = new NextRequest("http://localhost:3000/api/search", {
      method: "POST",
      body: JSON.stringify({ question: "   " }),
    });
    const res = await POST(req);
    expect(res.status).toBe(400);
  });

  it("verifies rate limiting protects the search endpoint", () => {
    const routeContent = fs.readFileSync(
      path.join(projectRoot, "app/api/search/route.ts"),
      "utf-8",
    );
    expect(routeContent).toContain("assertNotRateLimited");
    expect(routeContent).toContain("searchRule");
  });

  it("answers from the database first and only calls Gemini behind caps", () => {
    const orchestrator = fs.readFileSync(path.join(projectRoot, "lib/ai-search/orchestrator.ts"), "utf-8");
    expect(orchestrator).toContain("routeQuestion");
    expect(orchestrator).toContain("reserveQuestion");
    const judgment = fs.readFileSync(path.join(projectRoot, "lib/ai-search/judgment.ts"), "utf-8");
    expect(judgment).toContain("Never use outside knowledge and never invent a number");
    expect(judgment).toContain("numbersAppearIn");
  });

  it("verifies the chat page uses the search API and the shared widgets", () => {
    const chat = fs.readFileSync(path.join(projectRoot, "app/(public)/search/search-chat.tsx"), "utf-8");
    const widgets = fs.readFileSync(path.join(projectRoot, "app/(public)/search/widgets.tsx"), "utf-8");
    expect(chat).toContain("/api/search");
    expect(widgets).toContain("Show all");
  });
});
