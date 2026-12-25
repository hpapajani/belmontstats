import { beforeEach, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { db } from "@/lib/db/client";
import { athlete } from "@/schema";
import { buildSessionCookieValue } from "@/lib/auth/admin-session";
import { GET as searchRoster } from "@/app/api/admin/rosters/search/route";
import { resetDb } from "../helpers/db";

/**
 * T024 — contracts/roster-admin.md `GET /api/admin/rosters/search?name=&classYear=`.
 * Rekeyed from `grade` to `classYear` (003-v3-roadmap/class-year-alumni-model FR-009).
 */
function getSearch(
  name: string,
  classYear: string,
  cookieValue?: string,
): Promise<Response> {
  const headers: HeadersInit = {};
  if (cookieValue !== undefined) {
    headers["cookie"] = `admin_session=${cookieValue}`;
  }
  const params = new URLSearchParams({ name, classYear });
  const request = new NextRequest(
    `http://localhost/api/admin/rosters/search?${params}`,
    { headers },
  );
  return searchRoster(request);
}

describe("GET /api/admin/rosters/search", () => {
  beforeEach(async () => {
    await resetDb();
  });

  it("rejects a request with no session cookie", async () => {
    const response = await getSearch("Sarah Chen", "2028");
    expect(response.status).toBe(401);
  });

  it("returns an exact, case-insensitive, whitespace-trimmed match", async () => {
    await db
      .insert(athlete)
      .values({ firstName: "Sarah", lastName: "Chen", grade: 11, classYear: 2028 });

    const response = await getSearch(
      "  sarah   chen  ",
      "2028",
      buildSessionCookieValue(),
    );
    const body = await response.json();
    expect(response.status).toBe(200);
    expect(body.match.firstName).toBe("Sarah");
    expect(body.match.lastName).toBe("Chen");
  });

  it("returns null for no match", async () => {
    const response = await getSearch(
      "Nobody Here",
      "2030",
      buildSessionCookieValue(),
    );
    const body = await response.json();
    expect(body.match).toBeNull();
  });

  it("treats 2+ ambiguous matches identically to zero matches", async () => {
    await db.insert(athlete).values([
      { firstName: "Sam", lastName: "Lee", grade: 10, classYear: 2029 },
      { firstName: "Sam", lastName: "Lee", grade: 10, classYear: 2029 },
    ]);

    const response = await getSearch("Sam Lee", "2029", buildSessionCookieValue());
    const body = await response.json();
    expect(body.match).toBeNull();
  });
});
