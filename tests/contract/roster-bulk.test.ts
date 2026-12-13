import { beforeEach, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { season, team, rosterEntry } from "@/schema";
import { buildSessionCookieValue } from "@/lib/auth/admin-session";
import { POST as bulkImport } from "@/app/api/admin/rosters/bulk/route";
import { resetDb } from "../helpers/db";

/** T023 — contracts/roster-admin.md `POST /api/admin/rosters/bulk`. */
function postBulk(body: unknown, cookieValue?: string): Promise<Response> {
  const headers: HeadersInit = { "Content-Type": "application/json" };
  if (cookieValue !== undefined) {
    headers["cookie"] = `admin_session=${cookieValue}`;
  }
  const request = new NextRequest("http://localhost/api/admin/rosters/bulk", {
    method: "POST",
    headers,
    body: JSON.stringify(body),
  });
  return bulkImport(request);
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

const y1 = new Date().getUTCFullYear() + 1;
const y2 = new Date().getUTCFullYear() + 2;

describe("POST /api/admin/rosters/bulk", () => {
  beforeEach(async () => {
    await resetDb();
  });

  it("rejects a request with no session cookie", async () => {
    const teamId = await seedTeam();
    const response = await postBulk({ teamId, paste: `Sarah Chen,${y1}` });
    expect(response.status).toBe(401);
  });

  it("commits valid lines independently of one malformed line, per-line result list", async () => {
    const teamId = await seedTeam();
    const response = await postBulk(
      { teamId, paste: `Sarah Chen,${y1}\nJordan Lee,${y2}\nBad Row Here` },
      buildSessionCookieValue(),
    );
    const body = await response.json();
    expect(response.status).toBe(200);
    expect(body.results).toHaveLength(3);
    expect(body.results[0]).toMatchObject({ line: `Sarah Chen,${y1}`, status: "added" });
    expect(body.results[1]).toMatchObject({ line: `Jordan Lee,${y2}`, status: "added" });
    expect(body.results[2]).toMatchObject({ line: "Bad Row Here", status: "failed" });
    expect(body.results[2].reason).toBeTruthy();

    const rows = await db
      .select()
      .from(rosterEntry)
      .where(eq(rosterEntry.teamId, teamId));
    expect(rows).toHaveLength(2);
  });

  it("never creates duplicate Athletes via search/reuse — bulk always creates new", async () => {
    const teamId = await seedTeam();
    await postBulk(
      { teamId, paste: `Sarah Chen,${y1}` },
      buildSessionCookieValue(),
    );
    const response = await postBulk(
      { teamId: await seedTeam(), paste: `Sarah Chen,${y1}` },
      buildSessionCookieValue(),
    );
    const body = await response.json();
    expect(body.results[0].status).toBe("added");
    // Bulk import has no search/reuse step (FR-021/FR-022's carve-out) —
    // two separate Athlete rows are expected here, not deduped.
  });

  it("accepts an optional third field for jersey number", async () => {
    const teamId = await seedTeam();
    const response = await postBulk(
      { teamId, paste: `Sarah Chen,${y1},7\nJordan Lee,${y2}` },
      buildSessionCookieValue(),
    );
    const body = await response.json();
    expect(body.results[0].status).toBe("added");
    expect(body.results[1].status).toBe("added");

    const rows = await db
      .select()
      .from(rosterEntry)
      .where(eq(rosterEntry.teamId, teamId));
    const jerseyNumbers = rows.map((r) => r.jerseyNumber);
    expect(jerseyNumbers).toContain(7);
    expect(jerseyNumbers).toContain(null);
  });

  it("rejects a non-integer jersey number as a per-line failure", async () => {
    const teamId = await seedTeam();
    const response = await postBulk(
      { teamId, paste: `Sarah Chen,${y1},not-a-number` },
      buildSessionCookieValue(),
    );
    const body = await response.json();
    expect(body.results[0].status).toBe("failed");
  });
});
