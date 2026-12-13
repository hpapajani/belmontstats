import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { contributionRecord, game, gameEvent, gameStatBasketball, gameStatInvasion } from "@/schema";
import { POST as startSession } from "@/app/api/entry/[gameId]/session/route";
import { GET as readEvents, POST as sendEvents } from "@/app/api/entry/[gameId]/events/route";
import { POST as finish } from "@/app/api/entry/[gameId]/finish/route";
import { POST as postGameSubmit } from "@/app/api/entry/[gameId]/route";
import { crewCookieName, signCrewToken } from "@/lib/auth/crew-session";
import { resetDb } from "../helpers/db";
import { seedAthlete, seedGame } from "../helpers/seed";

/**
 * Live tracking routes, tested directly (the same way entry-submit.test.ts tests the old route).
 * They run against the isolated `test` schema, never your real data.
 */
beforeAll(() => {
  process.env.CREW_SESSION_SECRET = "test-secret-test-secret-test-secret-1234";
});
beforeEach(async () => {
  await resetDb();
});

const url = (gameId: string, path: string) => `http://localhost/api/entry/${gameId}/${path}`;
const params = (gameId: string) => ({ params: Promise.resolve({ gameId }) });
/** The cookie a crew phone would send after typing the PIN. */
const crew = (gameId: string) => ({ cookie: `${crewCookieName(gameId)}=${signCrewToken(gameId)}` });

function send(gameId: string, ops: unknown[], headers: Record<string, string> = crew(gameId), name = "J. Smith") {
  return sendEvents(
    new NextRequest(url(gameId, "events"), { method: "POST", headers, body: JSON.stringify({ contributorName: name, ops }) }),
    params(gameId),
  );
}
const get = (gameId: string) => readEvents(new NextRequest(url(gameId, "events"), { headers: crew(gameId) }), params(gameId));
const publish = (gameId: string) =>
  finish(new NextRequest(url(gameId, "finish"), { method: "POST", headers: crew(gameId), body: JSON.stringify({ contributorName: "J. Smith" }) }), params(gameId));

/** Builds an "add a play" operation. */
const add = (type: string, athleteId: string | null, extra: Record<string, unknown> = {}) => ({
  op: "add", id: randomUUID(), athleteId, type, occurredAt: new Date().toISOString(), ...extra,
});

describe("starting a crew session", () => {
  it("rejects a wrong PIN with 403 and sets no cookie", async () => {
    const { gameId } = await seedGame({ sport: "soccer", gender: "boys", pin: "123456" });
    const res = await startSession(new NextRequest(url(gameId, "session"), { method: "POST", body: JSON.stringify({ pin: "000000" }) }), params(gameId));
    expect(res.status).toBe(403);
    expect(res.headers.get("set-cookie")).toBeNull();
  });

  it("sets an HttpOnly cookie limited to this game when the PIN is right", async () => {
    const { gameId, pin } = await seedGame({ sport: "soccer", gender: "boys" });
    const res = await startSession(new NextRequest(url(gameId, "session"), { method: "POST", body: JSON.stringify({ pin }) }), params(gameId));
    expect(res.status).toBe(200);
    const cookie = res.headers.get("set-cookie") ?? "";
    expect(cookie).toContain(`crew_${gameId}=`);
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toContain(`Path=/api/entry/${gameId}`);
    expect(cookie).toMatch(/SameSite=lax/i);
  });
});

describe("who may send plays", () => {
  it("answers 401 when there is no cookie (the phone keeps its queue and asks for the code)", async () => {
    const { gameId } = await seedGame({ sport: "soccer", gender: "boys" });
    const res = await send(gameId, [add("goal", null)], {});
    expect(res.status).toBe(401);
    expect((await res.json()).error).toBe("SessionExpiredError");
  });

  it("answers 401 for another game's cookie", async () => {
    const a = await seedGame({ sport: "soccer", gender: "boys" });
    const b = await seedGame({ sport: "soccer", gender: "girls" });
    expect((await send(a.gameId, [add("goal", null)], crew(b.gameId))).status).toBe(401);
  });

  it("answers 403 when an admin revoked the PIN, even though the cookie is still valid", async () => {
    const { gameId } = await seedGame({ sport: "soccer", gender: "boys", pinRevoked: true });
    const res = await send(gameId, [add("goal", null)]);
    expect(res.status).toBe(403);
    expect((await res.json()).error).toBe("InvalidPinError");
  });

  it("refuses sports without live tracking", async () => {
    const { gameId } = await seedGame({ sport: "baseball", gender: "boys" });
    expect((await send(gameId, [add("goal", null)])).status).toBe(403);
  });
});

describe("sending and undoing plays", () => {
  it("saves a batch, lists it in order, and ignores a replay of the same plays", async () => {
    const { gameId, teamId } = await seedGame({ sport: "soccer", gender: "boys" });
    const a = await seedAthlete(teamId);
    const ops = [add("goal", a, { x: 30, y: 10 }), add("assist", a), add("save", null)];
    const first = await (await send(gameId, ops)).json();
    expect(first.results.map((r: { status: string }) => r.status)).toEqual(["saved", "saved", "saved"]);

    const replay = await (await send(gameId, ops)).json();
    expect(replay.results.map((r: { status: string }) => r.status)).toEqual(["duplicate", "duplicate", "duplicate"]);
    expect(await db.select().from(gameEvent).where(eq(gameEvent.gameId, gameId))).toHaveLength(3);

    const listed = await (await get(gameId)).json();
    expect(listed.events).toHaveLength(3);
    expect(listed.lateCount).toBe(0);
  });

  it("answers per play: a bad play is rejected and the good ones are still saved", async () => {
    const { gameId, teamId } = await seedGame({ sport: "soccer", gender: "boys" });
    const a = await seedAthlete(teamId);
    const stranger = await seedAthlete((await seedGame({ sport: "soccer", gender: "girls" })).teamId);
    const { results } = await (await send(gameId, [add("goal", a), add("nonsense", a), add("goal", stranger), add("goal", a, { x: 5 })])).json();
    expect(results.map((r: { status: string }) => r.status)).toEqual(["saved", "rejected", "rejected", "rejected"]);
    expect(results[1].reason).toBe("unknown action");
    expect(results[2].reason).toBe("player is not on this team");
    expect(results[3].reason).toBe("bad location");
  });

  it("only keeps a location for shot actions", async () => {
    const { gameId, teamId } = await seedGame({ sport: "soccer", gender: "boys" });
    const a = await seedAthlete(teamId);
    await send(gameId, [add("assist", a, { x: 10, y: 20 }), add("goal", a, { x: 10, y: 20 })]);
    const rows = await db.select().from(gameEvent).where(eq(gameEvent.gameId, gameId));
    expect(rows.find((r) => r.type === "assist")?.x).toBeNull();
    expect(rows.find((r) => r.type === "goal")?.x).toBe(10);
  });

  it("rejects a malformed request: too many plays, none, or no name", async () => {
    const { gameId } = await seedGame({ sport: "soccer", gender: "boys" });
    expect((await send(gameId, Array.from({ length: 51 }, () => add("goal", null)))).status).toBe(400);
    expect((await send(gameId, [])).status).toBe(400);
    expect((await send(gameId, [add("goal", null)], crew(gameId), "  ")).status).toBe(400);
  });

  it("enforces the per-player limits on the server (2 yellows), and frees a slot after an undo", async () => {
    const { gameId, teamId } = await seedGame({ sport: "soccer", gender: "boys" });
    const a = await seedAthlete(teamId);
    const y1 = add("yellow", a), y2 = add("yellow", a), y3 = add("yellow", a);
    const { results } = await (await send(gameId, [y1, y2, y3])).json();
    expect(results.map((r: { status: string }) => r.status)).toEqual(["saved", "saved", "rejected"]);
    expect(results[2].reason).toBe("limit reached");

    await send(gameId, [{ op: "remove", id: y1.id }]);
    const again = await (await send(gameId, [add("yellow", a)])).json();
    expect(again.results[0].status).toBe("saved");
  });

  it("undo hides the play, is safe to send twice, and unknown ids do not block the queue", async () => {
    const { gameId, teamId } = await seedGame({ sport: "soccer", gender: "boys" });
    const a = await seedAthlete(teamId);
    const goal = add("goal", a);
    await send(gameId, [goal]);
    const removal = { op: "remove", id: goal.id };
    const twice = await (await send(gameId, [removal, removal, { op: "remove", id: randomUUID() }])).json();
    expect(twice.results.map((r: { status: string }) => r.status)).toEqual(["removed", "removed", "removed"]);
    expect((await (await get(gameId)).json()).events).toHaveLength(0);
    // The row stays for the audit trail, marked deleted.
    const rows = await db.select().from(gameEvent).where(eq(gameEvent.gameId, gameId));
    expect(rows).toHaveLength(1);
    expect(rows[0]!.deletedAt).not.toBeNull();
  });
});

describe("Finish (publish)", () => {
  it("publishes the totals into the same table the old form used, and writes the audit row", async () => {
    const { gameId, teamId } = await seedGame({ sport: "soccer", gender: "boys" });
    const a = await seedAthlete(teamId);
    await send(gameId, [add("goal", a, { x: 5, y: 5 }), add("on_target", a, { x: 6, y: 6 }), add("assist", a), add("yellow", a)]);
    const res = await publish(gameId);
    expect(res.status).toBe(200);
    expect((await res.json()).gameStatus).toBe("stats_submitted");

    const [row] = await db.select().from(gameStatInvasion).where(eq(gameStatInvasion.gameId, gameId));
    expect(row).toMatchObject({ athleteId: a, goals: 1, shots: 2, assists: 1, saves: 0 });
    const [g] = await db.select().from(game).where(eq(game.id, gameId));
    expect(g!.finishedAt).not.toBeNull();
    expect(g!.gameStatus).toBe("stats_submitted");
    expect(await db.select().from(contributionRecord).where(eq(contributionRecord.gameId, gameId))).toHaveLength(1);
  });

  it("refuses to publish an empty game", async () => {
    const { gameId } = await seedGame({ sport: "soccer", gender: "boys" });
    const res = await publish(gameId);
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe("EmptySubmissionError");
  });

  it("counts plays that arrive after Finish as late, and a second Finish includes them", async () => {
    const { gameId, teamId } = await seedGame({ sport: "soccer", gender: "boys" });
    const a = await seedAthlete(teamId);
    await send(gameId, [add("goal", a)]);
    await publish(gameId);
    expect((await (await get(gameId)).json()).lateCount).toBe(0);

    await send(gameId, [add("goal", a), add("goal", a)]); // a second phone catches up
    expect((await (await get(gameId)).json()).lateCount).toBe(2);

    const second = await publish(gameId);
    expect((await second.json()).gameStatus).toBe("corrected");
    const [row] = await db.select().from(gameStatInvasion).where(eq(gameStatInvasion.gameId, gameId));
    expect(row!.goals).toBe(3);
    expect((await (await get(gameId)).json()).lateCount).toBe(0);
    expect(await db.select().from(contributionRecord).where(eq(contributionRecord.gameId, gameId))).toHaveLength(2);
  });

  it("publishes basketball into its own table, with points worked out from the plays", async () => {
    const { gameId, teamId } = await seedGame({ sport: "basketball", gender: "girls" });
    const a = await seedAthlete(teamId);
    await send(gameId, [add("pts3", a, { x: 20, y: 30 }), add("pts2", a, { x: 10, y: 10 }), add("pts1", a), add("reb", a), add("foul", a), add("flagrant", a), add("tech", a)]);
    expect((await publish(gameId)).status).toBe(200);
    const [row] = await db.select().from(gameStatBasketball).where(eq(gameStatBasketball.gameId, gameId));
    expect(row).toMatchObject({ points: 6, rebounds: 1, fouls: 2, assists: 0 });
  });

  it("needs a crew session", async () => {
    const { gameId } = await seedGame({ sport: "soccer", gender: "boys" });
    const res = await finish(new NextRequest(url(gameId, "finish"), { method: "POST", body: JSON.stringify({ contributorName: "J" }) }), params(gameId));
    expect(res.status).toBe(401);
  });
});

describe("post-game form submit (cookie instead of PIN)", () => {
  const submitWith = (gameId: string, headers: Record<string, string>, stats: unknown[]) =>
    postGameSubmit(
      new NextRequest(`http://localhost/api/entry/${gameId}`, { method: "POST", headers, body: JSON.stringify({ contributorName: "J. Smith", stats }) }),
      params(gameId),
    );

  it("saves the stats when the crew cookie is valid and no PIN is sent", async () => {
    const { gameId, teamId } = await seedGame({ sport: "soccer", gender: "boys" });
    const athleteId = await seedAthlete(teamId);
    const res = await submitWith(gameId, crew(gameId), [{ athleteId, statFields: { goals: 2, assists: 1, shots: 3, saves: 0 } }]);
    expect(res.status).toBe(200);
    const rows = await db.select().from(gameStatInvasion).where(eq(gameStatInvasion.gameId, gameId));
    expect(rows).toHaveLength(1);
    expect(rows[0]!.goals).toBe(2);
  });

  it("answers 401 with no cookie and no PIN", async () => {
    const { gameId, teamId } = await seedGame({ sport: "soccer", gender: "boys" });
    const athleteId = await seedAthlete(teamId);
    const res = await submitWith(gameId, {}, [{ athleteId, statFields: { goals: 1 } }]);
    expect(res.status).toBe(401);
  });

  it("answers 403 when the PIN was revoked, even with a valid cookie", async () => {
    const { gameId, teamId } = await seedGame({ sport: "soccer", gender: "boys", pinRevoked: true });
    const athleteId = await seedAthlete(teamId);
    const res = await submitWith(gameId, crew(gameId), [{ athleteId, statFields: { goals: 1 } }]);
    expect(res.status).toBe(403);
  });
});
