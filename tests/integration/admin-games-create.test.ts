import { beforeEach, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { contributionRecord, game, season, team } from "@/schema";
import { buildSessionCookieValue } from "@/lib/auth/admin-session";
import { POST as createGameRoute } from "@/app/api/admin/games/route";
import { resetDb } from "../helpers/db";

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
    .values({ sport: "soccer", gender: "boys", seasonId: seasonRow!.id })
    .returning();
  return teamRow!.id;
}

function createGame(body: Record<string, unknown>, cookieValue?: string): Promise<Response> {
  const headers: HeadersInit = { "Content-Type": "application/json" };
  if (cookieValue !== undefined) {
    headers["cookie"] = `admin_session=${cookieValue}`;
  }
  const request = new NextRequest("http://localhost/api/admin/games", {
    method: "POST",
    headers,
    body: JSON.stringify(body),
  });
  return createGameRoute(request);
}

describe("POST /api/admin/games", () => {
  beforeEach(async () => {
    await resetDb();
  });

  it("rejects a request with no session cookie", async () => {
    const teamId = await seedTeam();
    const response = await createGame({
      teamId,
      opponent: "Weston",
      date: "2026-10-20",
      homeAway: "home",
    });
    expect(response.status).toBe(401);
  });

  it("creates a game with a fresh PIN and audits it (FR-008/FR-018)", async () => {
    const teamId = await seedTeam();
    const response = await createGame(
      { teamId, opponent: "Weston", date: "2026-10-20", homeAway: "home" },
      buildSessionCookieValue(),
    );
    expect(response.status).toBe(201);
    const body = await response.json();
    expect(body.gameId).toBeTruthy();
    expect(body.pin).toMatch(/^\d+$/);

    const records = await db
      .select()
      .from(contributionRecord)
      .where(eq(contributionRecord.gameId, body.gameId));
    expect(records.some((r) => r.action === "create")).toBe(true);
  });

  it("creates an event/meet with eventName, startTime, and dual scores", async () => {
    const teamId = await seedTeam();
    const response = await createGame(
      {
        teamId,
        eventName: "Belmont Invitational",
        opponent: "Reggie Lewis Center",
        date: "2026-10-25",
        startTime: "9:30 AM",
        homeAway: "home",
        teamScore: 65,
        opponentScore: 50,
      },
      buildSessionCookieValue(),
    );
    expect(response.status).toBe(201);
    const body = await response.json();
    expect(body.gameId).toBeTruthy();

    const [row] = await db.select().from(game).where(eq(game.id, body.gameId));
    expect(row?.eventName).toBe("Belmont Invitational");
    expect(row?.opponent).toBe("Reggie Lewis Center");
    expect(row?.startTime).toBe("09:30"); // stored as 24-hour HH:MM
    expect(row?.teamScore).toBe(65);
    expect(row?.opponentScore).toBe(50);
  });

  it("rejects an exact duplicate (team, date, opponent) with 409 (FR-009)", async () => {
    const teamId = await seedTeam();
    const cookie = buildSessionCookieValue();
    const first = await createGame(
      { teamId, opponent: "Weston", date: "2026-10-20", homeAway: "home" },
      cookie,
    );
    expect(first.status).toBe(201);

    const second = await createGame(
      { teamId, opponent: "Weston", date: "2026-10-20", homeAway: "home" },
      cookie,
    );
    expect(second.status).toBe(409);
  });

  it("a Meet needs an event name (400 without one), but the opponent may stay blank (dual meets)", async () => {
    const teamId = await seedTeam();
    const noName = await createGame({ kind: "meet", teamId, date: "2026-10-21", homeAway: "home", opponent: "Newton" }, buildSessionCookieValue());
    expect(noName.status).toBe(400);
    const ok = await createGame({ kind: "meet", teamId, eventName: "Middlesex Relays", date: "2026-10-21", homeAway: "home" }, buildSessionCookieValue());
    expect(ok.status).toBe(201);
    const [row] = await db.select().from(game).where(eq(game.id, (await ok.json()).gameId));
    expect(row?.eventName).toBe("Middlesex Relays");
    expect(row?.opponent).toBe("Middlesex Relays"); // falls back to the event name
  });

  it("stores the start time in one format (24-hour HH:MM) whatever was typed", async () => {
    const teamId = await seedTeam();
    const res = await createGame({ teamId, opponent: "Weston", date: "2026-10-22", homeAway: "away", startTime: "3:30 PM" }, buildSessionCookieValue());
    const [row] = await db.select().from(game).where(eq(game.id, (await res.json()).gameId));
    expect(row?.startTime).toBe("15:30");
  });
});
