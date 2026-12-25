import { beforeEach, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { season, team, rosterEntry } from "@/schema";
import { buildSessionCookieValue } from "@/lib/auth/admin-session";
import { POST as createRoster } from "@/app/api/admin/rosters/route";
import { resetDb } from "../helpers/db";

/** T017 — contracts/roster-admin.md `POST /api/admin/rosters` (one-at-a-time create). */
function postRoster(body: unknown, cookieValue?: string): Promise<Response> {
  const headers: HeadersInit = { "Content-Type": "application/json" };
  if (cookieValue !== undefined) {
    headers["cookie"] = `admin_session=${cookieValue}`;
  }
  const request = new NextRequest("http://localhost/api/admin/rosters", {
    method: "POST",
    headers,
    body: JSON.stringify(body),
  });
  return createRoster(request);
}

async function seedTeam(): Promise<string> {
  const [seasonRow] = await db
    .insert(season)
    .values({
      label: "Fall 2026",
      startDate: "2026-09-01",
      endDate: "2026-11-15",
      seasonType: "fall",
    })
    .returning();
  const [teamRow] = await db
    .insert(team)
    .values({ sport: "soccer", gender: "girls", seasonId: seasonRow!.id })
    .returning();
  return teamRow!.id;
}

const nextYear = new Date().getUTCFullYear() + 1;

describe("POST /api/admin/rosters", () => {
  beforeEach(async () => {
    await resetDb();
  });

  it("rejects a request with no session cookie", async () => {
    const teamId = await seedTeam();
    const response = await postRoster({
      teamId,
      firstName: "Sarah",
      lastName: "Chen",
      classYear: nextYear,
      reuseAthleteId: null,
    });
    expect(response.status).toBe(401);
  });

  it("rejects an empty name with 400 EmptyNameError", async () => {
    const teamId = await seedTeam();
    const response = await postRoster(
      { teamId, firstName: "", lastName: "Chen", classYear: nextYear, reuseAthleteId: null },
      buildSessionCookieValue(),
    );
    const body = await response.json();
    expect(response.status).toBe(400);
    expect(body.error).toBe("EmptyNameError");
  });

  it("rejects an out-of-range classYear with 400 InvalidClassYearError", async () => {
    const teamId = await seedTeam();
    const response = await postRoster(
      { teamId, firstName: "Sarah", lastName: "Chen", classYear: 1800, reuseAthleteId: null },
      buildSessionCookieValue(),
    );
    const body = await response.json();
    expect(response.status).toBe(400);
    expect(body.error).toBe("InvalidClassYearError");
  });

  it("creates a new Athlete + RosterEntry and returns 201", async () => {
    const teamId = await seedTeam();
    const response = await postRoster(
      { teamId, firstName: "Sarah", lastName: "Chen", classYear: nextYear, reuseAthleteId: null },
      buildSessionCookieValue(),
    );
    const body = await response.json();
    expect(response.status).toBe(201);
    expect(body.athleteId).toBeTruthy();
    expect(body.rosterEntryId).toBeTruthy();

    const rows = await db
      .select()
      .from(rosterEntry)
      .where(eq(rosterEntry.athleteId, body.athleteId));
    expect(rows).toHaveLength(1);
    expect(rows[0]?.teamId).toBe(teamId);
  });

  it("links an existing athlete via reuseAthleteId without creating a new one", async () => {
    const teamId = await seedTeam();
    const first = await postRoster(
      { teamId, firstName: "Sarah", lastName: "Chen", classYear: nextYear, reuseAthleteId: null },
      buildSessionCookieValue(),
    );
    const firstBody = await first.json();

    const secondTeamId = await seedTeam();
    const second = await postRoster(
      {
        teamId: secondTeamId,
        firstName: "unused",
        lastName: "unused",
        classYear: nextYear,
        reuseAthleteId: firstBody.athleteId,
      },
      buildSessionCookieValue(),
    );
    const secondBody = await second.json();
    expect(second.status).toBe(201);
    expect(secondBody.athleteId).toBe(firstBody.athleteId);
  });

  it("accepts an optional jerseyNumber at creation", async () => {
    const teamId = await seedTeam();
    const response = await postRoster(
      {
        teamId,
        firstName: "Sarah",
        lastName: "Chen",
        classYear: nextYear,
        reuseAthleteId: null,
        jerseyNumber: 7,
      },
      buildSessionCookieValue(),
    );
    const body = await response.json();
    expect(response.status).toBe(201);

    const rows = await db
      .select()
      .from(rosterEntry)
      .where(eq(rosterEntry.athleteId, body.athleteId));
    expect(rows[0]?.jerseyNumber).toBe(7);
  });
});
