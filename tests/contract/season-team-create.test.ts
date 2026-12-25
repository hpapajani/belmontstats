import { beforeEach, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { buildSessionCookieValue } from "@/lib/auth/admin-session";
import { POST as createSeasonTeam } from "@/app/api/admin/season-teams/route";
import { resetDb } from "../helpers/db";

/** T025 — contracts/roster-admin.md `POST /api/admin/season-teams`. */
function postSeasonTeam(body: unknown, cookieValue?: string): Promise<Response> {
  const headers: HeadersInit = { "Content-Type": "application/json" };
  if (cookieValue !== undefined) {
    headers["cookie"] = `admin_session=${cookieValue}`;
  }
  const request = new NextRequest("http://localhost/api/admin/season-teams", {
    method: "POST",
    headers,
    body: JSON.stringify(body),
  });
  return createSeasonTeam(request);
}

const VALID_BODY = {
  sport: "soccer",
  gender: "girls",
  seasonType: "fall" as const,
  year: 2027,
};

describe("POST /api/admin/season-teams", () => {
  beforeEach(async () => {
    await resetDb();
  });

  it("rejects a request with no session cookie", async () => {
    const response = await postSeasonTeam(VALID_BODY);
    expect(response.status).toBe(401);
  });

  it("rejects a sport/gender combo not in schoolConfig with 400 InvalidSportError", async () => {
    const response = await postSeasonTeam(
      { ...VALID_BODY, sport: "baseball", gender: "girls" },
      buildSessionCookieValue(),
    );
    const body = await response.json();
    expect(response.status).toBe(400);
    expect(body.error).toBe("InvalidSportError");
  });

  it("creates a new Season + Team and returns 201", async () => {
    const response = await postSeasonTeam(VALID_BODY, buildSessionCookieValue());
    const body = await response.json();
    expect(response.status).toBe(201);
    expect(body.teamId).toBeTruthy();
    expect(body.seasonId).toBeTruthy();
  });

  it("reuses an existing Season matching (label, seasonType) for a second team", async () => {
    const first = await postSeasonTeam(VALID_BODY, buildSessionCookieValue());
    const firstBody = await first.json();

    const second = await postSeasonTeam(
      { ...VALID_BODY, sport: "tennis", gender: "boys" },
      buildSessionCookieValue(),
    );
    const secondBody = await second.json();
    expect(second.status).toBe(201);
    expect(secondBody.seasonId).toBe(firstBody.seasonId);
  });

  it("rejects a duplicate team for the same sport/gender/season with 409 DuplicateTeamError", async () => {
    await postSeasonTeam(VALID_BODY, buildSessionCookieValue());
    const response = await postSeasonTeam(VALID_BODY, buildSessionCookieValue());
    const body = await response.json();
    expect(response.status).toBe(409);
    expect(body.error).toBe("DuplicateTeamError");
  });
});
