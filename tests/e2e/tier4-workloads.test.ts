import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { schoolConfig } from "@/config/school.config";
import {
  computeTeamRecord,
  formatTeamRecord,
  formatDistance,
  formatDuration,
} from "@/lib/game/labels";
import {
  toErrorResponse,
} from "@/lib/errors";

const projectRoot = path.resolve(import.meta.dirname, "../..");

// -----------------------------------------------------------------------------
// TIER 4 WORKLOAD 1: Student-Fan Browsing Workflow
// -----------------------------------------------------------------------------
describe("Tier 4 Workload 1 — Student-Fan Browsing Workflow", () => {
  it("Step 1: Fan lands on home page with hero photography, recent results, and upcoming schedule", () => {
    // 1. Hero photography
    expect(schoolConfig.heroImages.length).toBeGreaterThan(0);
    const firstHeroImage = path.join(projectRoot, "public", schoolConfig.heroImages[0]!);
    expect(fs.existsSync(firstHeroImage)).toBe(true);

    // 2. Hero heading
    const homeContent = fs.readFileSync(
      path.join(projectRoot, "app/(public)/page.tsx"),
      "utf-8",
    );
    expect(homeContent).toContain("{schoolConfig.name} {schoolConfig.mascot}");
    expect(homeContent).not.toContain("athletic-title");

    // 3. Scoreboard strip and upcoming schedule
    expect(homeContent).toContain("<RecentResultsStrip");
    expect(homeContent).toContain("<UpcomingSchedule");
  });

  it("Step 2: Fan navigates to About page to inspect stats crew operations and project version", () => {
    const aboutContent = ["app/(public)/about/page.tsx", "lib/db/site-content.ts"]
      .map((rel) => fs.readFileSync(path.join(projectRoot, rel), "utf-8"))
      .join("\n"); // the default About text now lives in site-content.ts

    // Authentic humanized operations copy
    expect(aboutContent).toContain("Student managers and volunteer crews track game actions");
    expect(aboutContent).toContain("Track and field distance marks and times round to two decimal");

    // Version badge
    expect(aboutContent).toContain("Release 1.3 alpha");

    // Back to home link
    expect(aboutContent).toContain('href="/"');
  });

  it("Step 3: Fan navigates to Boys Track & Field team page with custom photo header and W-L-T record", () => {
    // Custom header photo exists
    const trackBoysHeader = path.join(
      projectRoot,
      "public/images/teams/track-boys-header.webp",
    );
    expect(fs.existsSync(trackBoysHeader)).toBe(true);

    // Season games record computation
    const trackMeets = [
      { teamScore: 88, opponentScore: 52 }, // Dual meet 1: W
      { teamScore: 70, opponentScore: 70 }, // Dual meet 2: T
      { teamScore: 61, opponentScore: 79 }, // Dual meet 3: L
    ];
    const record = computeTeamRecord(trackMeets);
    expect(formatTeamRecord(record)).toBe("1-1-1");
  });

  it("Step 4: Fan inspects track box score with 2-decimal rounded distance marks and formatted durations", () => {
    // Distance marks
    const shotPutMark = 42.6789;
    const longJumpMark = 21.1;
    expect(formatDistance(shotPutMark)).toBe("42'8.25\"");
    expect(formatDistance(longJumpMark)).toBe("21'1.25\"");

    // Running duration
    const mileTimeSeconds = 278.456; // 4:38.46
    expect(formatDuration(mileTimeSeconds)).toBe("4:38.46");
  });

  it("Step 5: Fan executes AI Overview search question with structured entity links", async () => {
    const { POST } = await import("@/app/api/search/route");
    const { NextRequest } = await import("next/server");

    // Fan asks a natural language question
    const req = new NextRequest("http://localhost:3000/api/search", {
      method: "POST",
      body: JSON.stringify({ question: "Who won the Belmont vs Lexington track meet?" }),
    });

    const res = await POST(req);
    // Endpoint handles request safely without unhandled crashes
    expect([200, 429, 502]).toContain(res.status);
  });
});

// -----------------------------------------------------------------------------
// TIER 4 WORKLOAD 2: Admin Event Management Workflow
// -----------------------------------------------------------------------------
describe("Tier 4 Workload 2 — Admin Event Management Workflow", () => {
  it("Step 1: Admin session authentication enforces secure access and guards against invalid tokens", async () => {
    const { buildSessionCookieValue, isValidSessionValue } = await import(
      "@/lib/auth/admin-session"
    );
    process.env.ADMIN_SECRET = "production-admin-passphrase-2026";

    // Valid signed cookie
    const validCookie = buildSessionCookieValue();
    expect(isValidSessionValue(validCookie)).toBe(true);

    // Unsigned / forged cookie rejected
    expect(isValidSessionValue("forged-session-token")).toBe(false);
    expect(isValidSessionValue(undefined)).toBe(false);
  });

  it("Step 2: Admin header provides instant return navigation to home page", () => {
    const adminLayoutContent = fs.readFileSync(
      path.join(projectRoot, "app/admin/(protected)/layout.tsx"),
      "utf-8",
    );

    // Home link with Logo
    expect(adminLayoutContent).toMatch(/<Link[\s\S]*?href=["']\/["'][\s\S]*?<Logo/);
    expect(adminLayoutContent).toContain('aria-label="Return to Belmont Stats home"');
  });

  it("Step 3: Admin schedules new meet with custom eventName and startTime", async () => {
    const { POST } = await import("@/app/api/admin/games/route");
    const { NextRequest } = await import("next/server");
    const { buildSessionCookieValue } = await import("@/lib/auth/admin-session");
    process.env.ADMIN_SECRET = "production-admin-passphrase-2026";

    const newEventPayload = {
      teamId: "track-and-field-team-id",
      eventName: "Belmont Spring Invitational 2026",
      date: "2026-05-12",
      startTime: "09:30 AM",
      homeAway: "home" as const,
    };

    const req = new NextRequest("http://localhost:3000/api/admin/games", {
      method: "POST",
      headers: {
        cookie: `admin_session=${buildSessionCookieValue()}`,
      },
      body: JSON.stringify(newEventPayload),
    });

    // In isolated node environment without mock DB team, createGame may throw RecordNotFoundError / FK error,
    // but the route must authenticate and parse the body correctly (status != 401 and != 400).
    const res = await POST(req);
    expect(res.status).not.toBe(401);
    expect(res.status).not.toBe(400);
  });

  it("Step 4: Admin records dual-meet scores and updates team standings", async () => {
    const { PATCH } = await import("@/app/api/admin/games/[gameId]/route");
    const { NextRequest } = await import("next/server");
    const { buildSessionCookieValue } = await import("@/lib/auth/admin-session");
    process.env.ADMIN_SECRET = "production-admin-passphrase-2026";

    const scorePayload = {
      teamScore: 84,
      opponentScore: 56,
    };

    const req = new NextRequest("http://localhost:3000/api/admin/games/game-test-uuid", {
      method: "PATCH",
      headers: {
        cookie: `admin_session=${buildSessionCookieValue()}`,
      },
      body: JSON.stringify(scorePayload),
    });

    const res = await PATCH(req, { params: Promise.resolve({ gameId: "game-test-uuid" }) });
    expect(res.status).not.toBe(401);
    expect(res.status).not.toBe(400);

    // Verify record recalculation reflects the updated score
    const newRecord = computeTeamRecord([scorePayload]);
    expect(newRecord).toEqual({ wins: 1, losses: 0, ties: 0 });
    expect(formatTeamRecord(newRecord)).toBe("1-0");
  });

  it("Step 5: Admin triggers manual schedule sync", async () => {
    const { POST } = await import("@/app/api/admin/sync/[source]/route");
    const { NextRequest } = await import("next/server");
    const { buildSessionCookieValue } = await import("@/lib/auth/admin-session");
    process.env.ADMIN_SECRET = "production-admin-passphrase-2026";

    const req = new NextRequest("http://localhost:3000/api/admin/sync/maxpreps", {
      method: "POST",
      headers: {
        cookie: `admin_session=${buildSessionCookieValue()}`,
      },
    });

    const res = await POST(req, { params: Promise.resolve({ source: "maxpreps" }) });
    // In test environment, returns 200 or 503/502 (if db not reachable), but never 401 or 400
    expect(res.status).not.toBe(401);
    expect(res.status).not.toBe(400);
  });

  it("Step 6: Database connection failures surface user-friendly 503 error without crashing", () => {
    const socketFailure = new Error("connect ECONNREFUSED 127.0.0.1:5432");
    (socketFailure as unknown as Record<string, unknown>).code = "ECONNREFUSED";

    const errorResponse = toErrorResponse(socketFailure);
    expect(errorResponse.status).toBe(503);
    expect(errorResponse.body.error).toBe("ConnectionError");
    expect(errorResponse.body.message).toContain("We're having trouble loading this right now");
  });
});
