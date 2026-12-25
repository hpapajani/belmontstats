import { beforeEach, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { buildSessionCookieValue } from "@/lib/auth/admin-session";
import { db } from "@/lib/db/client";
import { gamePendingResult } from "@/schema";
import { resetDb } from "../helpers/db";
import { seedGame } from "../helpers/seed";
import { GET as getReview } from "@/app/api/admin/backfill-review/route";
import { POST as postResolve } from "@/app/api/admin/backfill-review/resolve/route";

function getReviewList(cookieValue?: string): Promise<Response> {
  const headers: HeadersInit = {};
  if (cookieValue !== undefined) {
    headers["cookie"] = `admin_session=${cookieValue}`;
  }
  return getReview(
    new NextRequest("http://localhost/api/admin/backfill-review", { headers }),
  );
}

function postResolveReview(
  body: unknown,
  cookieValue?: string,
): Promise<Response> {
  const headers: HeadersInit = { "Content-Type": "application/json" };
  if (cookieValue !== undefined) {
    headers["cookie"] = `admin_session=${cookieValue}`;
  }
  return postResolve(
    new NextRequest("http://localhost/api/admin/backfill-review/resolve", {
      method: "POST",
      headers,
      body: JSON.stringify(body),
    }),
  );
}

describe("GET /api/admin/backfill-review", () => {
  beforeEach(async () => {
    await resetDb();
  });

  it("rejects a request with no session cookie", async () => {
    const response = await getReviewList();
    expect(response.status).toBe(401);
  });

  it("returns the pending groups", async () => {
    const { gameId, teamId } = await seedGame({
      sport: "cross_country",
      gender: "boys",
    });
    await db.insert(gamePendingResult).values({
      gameId,
      teamId,
      athleteName: "Pending Athlete",
      eventName: "5000 Meter Run",
      resultValue: 1000,
      resultType: "time",
    });

    const response = await getReviewList(buildSessionCookieValue());
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.groups).toHaveLength(1);
    expect(body.groups[0].athleteName).toBe("Pending Athlete");
  });
});

describe("POST /api/admin/backfill-review/resolve", () => {
  beforeEach(async () => {
    await resetDb();
  });

  it("rejects a request with no session cookie", async () => {
    const response = await postResolveReview({
      teamId: "x",
      athleteName: "y",
      action: "ignore",
    });
    expect(response.status).toBe(401);
  });

  it("rejects a malformed body with 400", async () => {
    const response = await postResolveReview(
      { teamId: "x" },
      buildSessionCookieValue(),
    );
    expect(response.status).toBe(400);
  });

  it("resolves 'ignore' and clears the pending row", async () => {
    const { gameId, teamId } = await seedGame({
      sport: "cross_country",
      gender: "boys",
    });
    await db.insert(gamePendingResult).values({
      gameId,
      teamId,
      athleteName: "Pending Athlete",
      eventName: "5000 Meter Run",
      resultValue: 1000,
      resultType: "time",
    });

    const response = await postResolveReview(
      { teamId, athleteName: "Pending Athlete", action: "ignore" },
      buildSessionCookieValue(),
    );
    expect(response.status).toBe(200);

    const listResponse = await getReviewList(buildSessionCookieValue());
    const body = await listResponse.json();
    expect(body.groups).toHaveLength(0);
  });

  it("returns 404 for a (team, name) pair with nothing pending", async () => {
    const response = await postResolveReview(
      {
        teamId: "00000000-0000-0000-0000-000000000000",
        athleteName: "Nobody",
        action: "ignore",
      },
      buildSessionCookieValue(),
    );
    expect(response.status).toBe(404);
  });
});
