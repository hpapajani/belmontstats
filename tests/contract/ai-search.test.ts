import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { game, gameStatInvasion, rateLimitBucket } from "@/schema";
import { hashPin } from "@/lib/auth/hash";
import { submitBoxScore } from "@/lib/db/box-score";
import { assertNotRateLimited, geminiSearchRule } from "@/lib/auth/rate-limit";
import { invalidateNameIndex } from "@/lib/ai-search/name-index";
import { CAPS, pacificDay } from "@/lib/ai-search/limits";
import { DECLINE_MESSAGE } from "@/lib/ai-search/types";
import { resetDb } from "../helpers/db";
import { seedAthlete, seedGame } from "../helpers/seed";

vi.mock("@/lib/ai-search/model-call", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/ai-search/model-call")>();
  return { ...actual, callModel: vi.fn() };
});

import { callModel, GeminiCallError } from "@/lib/ai-search/model-call";
import { POST } from "@/app/api/search/route";

// the test database is remote, so seeding takes real time
vi.setConfig({ testTimeout: 120_000, hookTimeout: 120_000 });

const model = vi.mocked(callModel);
const reply = (text: string) => ({ text, tokensIn: 100, tokensOut: 20, thoughtTokens: 0, ms: 5 });

function postSearch(question: string, opts: { ip?: string; context?: unknown } = {}): Promise<Response> {
  const request = new NextRequest("http://localhost/api/search", {
    method: "POST",
    headers: { "x-forwarded-for": opts.ip ?? "1.2.3.4" },
    body: JSON.stringify({ question, context: opts.context }),
  });
  return POST(request);
}

/** Puts today's Gemini counter at the cap, whether or not a row exists yet. */
async function fillDailyCap(): Promise<void> {
  await db
    .insert(rateLimitBucket)
    .values({ key: "gem:day", windowStart: new Date(`${pacificDay(Date.now())}T00:00:00.000Z`), count: CAPS.dailyGeminiQuestions })
    .onConflictDoUpdate({ target: [rateLimitBucket.key, rateLimitBucket.windowStart], set: { count: CAPS.dailyGeminiQuestions } });
}

async function setScore(gameId: string, us: number, them: number): Promise<void> {
  await db.update(game).set({ teamScore: us, opponentScore: them, gameStatus: "final_score_only" }).where(eq(game.id, gameId));
}

/** Girls soccer with one scored win and one scored loss. */
async function seedRecord() {
  const first = await seedGame({ sport: "soccer", gender: "girls", opponent: "Watertown", date: "2026-10-10" });
  await setScore(first.gameId, 3, 1);
  const second = await seedGame({ sport: "soccer", gender: "girls", teamId: first.teamId, opponent: "Arlington", date: "2026-10-17" });
  await setScore(second.gameId, 0, 1);
  return first.teamId;
}

describe("POST /api/search", () => {
  beforeEach(async () => {
    await resetDb();
    invalidateNameIndex();
    model.mockReset();
  });

  it("rejects a malformed body with 400", async () => {
    expect((await postSearch("")).status).toBe(400);
  });

  it("answers a record question from the database with no model call", async () => {
    const teamId = await seedRecord();
    const res = await postSearch("Girls soccer record");
    const body = await res.json();
    expect(res.status).toBe(200);
    expect(body.kind).toBe("router");
    expect(body.widget.kind).toBe("record");
    expect(body.widget.tiles[0]).toEqual({ value: "1-1", label: "Record" });
    expect(body.sentence.map((s: { t: string }) => s.t).join("")).toContain("Girls Soccer is 1-1 this season");
    expect(body.shareQuery).toBe("Girls soccer record");
    expect(body.context).toEqual({ shape: "record", teamId });
    expect(body.judgmentAvailable).toBe(true);
    expect(model).not.toHaveBeenCalled();
  });

  it("answers 'did we beat X' and 'next game' without a model call", async () => {
    await seedRecord();
    const res = await postSearch("Did we beat Watertown?");
    const body = await res.json();
    expect(body.sentence.map((s: { t: string }) => s.t).join("")).toContain("Yes. Girls Soccer beat Watertown 3-1");
    expect(body.widget.kind).toBe("score");
    expect(body.widget.note).toBe("Only the final score was recorded for this game.");
    expect(model).not.toHaveBeenCalled();
  });

  it("ranks leaders from recorded stats and links the athlete", async () => {
    const { gameId, teamId } = await seedGame({ sport: "soccer", gender: "girls", gameStatus: "awaiting_stats" });
    const athleteId = await seedAthlete(teamId, { firstName: "Jane", lastName: "Doe" });
    await submitBoxScore({
      gameId,
      contributorName: "Coach",
      stats: [{ athleteId, statFields: { goals: 3, assists: 1, shots: 5, saves: 0 } }],
      ipAddress: "127.0.0.1",
    });
    const body = await (await postSearch("Who leads girls soccer in goals?")).json();
    expect(body.sentence[0]).toMatchObject({ t: "Jane Doe", href: `/athlete/${athleteId}` });
    expect(body.widget.kind).toBe("leaders");
    expect(body.widget.rows[0].values.goals).toBe(3);
    expect(body.widget.coverage).toBe("Stats recorded for 1 of 1 game.");
    expect(model).not.toHaveBeenCalled();
  });

  it("answers a one-athlete stat question", async () => {
    const { gameId, teamId } = await seedGame({ sport: "soccer", gender: "girls", gameStatus: "awaiting_stats" });
    const athleteId = await seedAthlete(teamId, { firstName: "Riley", lastName: "Nakamura" });
    await submitBoxScore({
      gameId,
      contributorName: "Coach",
      stats: [{ athleteId, statFields: { goals: 4, assists: 2, shots: 6, saves: 0 } }],
      ipAddress: "127.0.0.1",
    });
    const body = await (await postSearch("How many goals has Riley Nakamura scored this season?")).json();
    const text = body.sentence.map((s: { t: string }) => s.t).join("");
    expect(text).toContain("has 4 goals this season, 1st on Girls Soccer");
  });

  it("declines with the fixed message when the classifier returns none", async () => {
    await seedRecord();
    model.mockResolvedValue(reply('{"shape":"none"}'));
    const body = await (await postSearch("Will Belmont win states?")).json();
    expect(body.kind).toBe("decline");
    expect(body.sentence[0].t).toBe(DECLINE_MESSAGE);
    expect(body.shareQuery).toBeNull();
    expect(body.chips).toEqual([]); // the ask page shows no suggested responses
    expect(model).toHaveBeenCalledTimes(1);
  });

  it("answers a classified question from the database, not from the model", async () => {
    await seedRecord();
    model.mockResolvedValue(reply('{"shape":"record","team":"girls soccer"}'));
    const body = await (await postSearch("tell me about whatever")).json();
    expect(body.kind).toBe("router");
    expect(body.widget.kind).toBe("record");
    expect(body.shareQuery).toBeNull(); // a link would only decline
    expect(model).toHaveBeenCalledTimes(1);
  });

  it("treats an unknown classifier shape as none", async () => {
    await seedRecord();
    model.mockResolvedValue(reply('{"shape":"prediction"}'));
    const body = await (await postSearch("tell me about whatever")).json();
    expect(body.kind).toBe("decline");
  });

  it("shows the limit message once the daily cap is reached, without a model call", async () => {
    await seedRecord();
    await fillDailyCap();
    const body = await (await postSearch("tell me about whatever")).json();
    expect(body.kind).toBe("limit");
    expect(body.sentence[0].t).toBe("Written answers are at their daily limit. Try again tomorrow.");
    expect(body.judgmentAvailable).toBe(false);
    expect(model).not.toHaveBeenCalled();
    // router answers keep working
    const router = await (await postSearch("Girls soccer record")).json();
    expect(router.kind).toBe("router");
    expect(router.judgmentAvailable).toBe(false);
  });

  it("falls back to a decline and records the failure when the model call fails", async () => {
    await seedRecord();
    model.mockRejectedValue(new GeminiCallError("rate_limited", "quota"));
    const body = await (await postSearch("tell me about whatever")).json();
    expect(body.kind).toBe("decline");
    // the 429 opened the breaker, so a second Gemini-bound question is refused without calling again
    const again = await (await postSearch("tell me about something else")).json();
    expect(again.kind).toBe("limit");
    expect(model).toHaveBeenCalledTimes(1);
  });

  it("asks which team when a sport has boys and girls teams", async () => {
    await seedGame({ sport: "soccer", gender: "girls" });
    await seedGame({ sport: "soccer", gender: "boys" });
    const body = await (await postSearch("soccer record")).json();
    expect(body.kind).toBe("clarify");
    expect(body.sentence[0].t).toContain("Boys Soccer");
    expect(body.chips).toEqual([]);
  });

  it("uses the last answer's team for a follow-up and ignores ids that don't exist", async () => {
    const teamId = await seedRecord();
    const first = await (await postSearch("Girls soccer record")).json();
    const follow = await (await postSearch("When is the next game?", { context: [first.context] })).json();
    expect(follow.sentence.map((s: { t: string }) => s.t).join("")).toContain("Girls Soccer");
    const fake = "11111111-1111-4111-8111-111111111111";
    const ignored = await (await postSearch("When is the next game?", { context: [{ shape: "record", teamId: fake }] })).json();
    expect(ignored.kind).toBe("clarify");
    expect(first.context.teamId).toBe(teamId);
  });

  it("returns 429 once a visitor has asked 20 Gemini-bound questions in an hour, while router answers still work", async () => {
    await seedRecord();
    const ip = "5.5.5.5";
    for (let i = 0; i < geminiSearchRule.limit; i++) {
      await assertNotRateLimited("search-gemini", ip, geminiSearchRule);
    }
    const router = await postSearch("Girls soccer record", { ip });
    expect(router.status).toBe(200);
    const res = await postSearch("tell me about whatever", { ip });
    expect(res.status).toBe(429);
    expect((await res.json()).error).toBe("RateLimitedError");
    expect(model).not.toHaveBeenCalled();
  });
});

describe("judgment questions", () => {
  /** Two girls soccer athletes with stats in `games` games: Ana scores 2 a game, Ben 1. */
  async function seedTwoAthletes(games: number) {
    const first = await seedGame({ sport: "soccer", gender: "girls", gameStatus: "stats_submitted", date: "2026-09-01" });
    const ana = await seedAthlete(first.teamId, { firstName: "Ana", lastName: "Alpha" });
    const ben = await seedAthlete(first.teamId, { firstName: "Ben", lastName: "Beta" });
    const extra =
      games > 1
        ? await db
            .insert(game)
            .values(
              Array.from({ length: games - 1 }, (_, i) => ({
                teamId: first.teamId,
                opponent: `Opp ${i + 1}`,
                date: `2026-09-0${i + 2}`,
                homeAway: "home" as const,
                pinHash: hashPin("123456"),
                gameStatus: "stats_submitted" as const,
              })),
            )
            .returning({ id: game.id })
        : [];
    const ids = [first.gameId, ...extra.map((g) => g.id)];
    await db.insert(gameStatInvasion).values(
      ids.flatMap((gameId) => [
        { gameId, athleteId: ana, goals: 2, assists: 0, shots: 4, saves: 0 },
        { gameId, athleteId: ben, goals: 1, assists: 1, shots: 3, saves: 0 },
      ]),
    );
    return { teamId: first.teamId, ana, ben };
  }

  const good = JSON.stringify({
    verdict: "Ana Alpha is the stronger scorer.",
    evidence: ["Ana scores 2 goals per game and Ben scores 1."],
    caveat: "Both played all 5 games.",
  });

  beforeEach(async () => {
    await resetDb();
    
    invalidateNameIndex();
    model.mockReset();
  });

  it("makes one Hydrogen call, checks the numbers and caches the result", async () => {
    await seedTwoAthletes(5);
    model.mockResolvedValue(reply(good));
    const body = await (await postSearch("Who's better, Ana Alpha or Ben Beta?")).json();
    expect(body.kind).toBe("judgment");
    expect(body.sentence.map((s: { t: string }) => s.t).join("")).toContain("Ana Alpha is the stronger scorer.");
    expect(body.widget.kind).toBe("compare");
    expect(body.shareQuery).toBeNull();
    expect(model).toHaveBeenCalledTimes(1);
    const cfg = model.mock.calls[0]![0];
    expect(cfg.model).toBe("gemini-4-hydrogen");
    expect(cfg.thinkingLevel).toBe("low");
    expect(cfg.maxOutputTokens).toBe(800);
    expect(cfg.timeoutMs).toBe(8000);

    // same pair again: served from the 24 hour cache
    const again = await (await postSearch("Who is better, Ben Beta or Ana Alpha?", { ip: "9.9.9.9" })).json();
    expect(again.kind).toBe("judgment");
    expect(model).toHaveBeenCalledTimes(1);
  });

  it("gates on coverage in code: no model call when stats are too thin", async () => {
    await seedTwoAthletes(2); // fewer than 5 recorded games
    const body = await (await postSearch("Who's better, Ana Alpha or Ben Beta?")).json();
    expect(body.kind).toBe("router");
    expect(body.sentence.map((s: { t: string }) => s.t).join("")).toContain("I can't make a fair call yet");
    expect(body.widget.rows.every((r: { a: string | null }) => r.a === null)).toBe(true);
    expect(body.shareQuery).toBeNull();
    expect(model).not.toHaveBeenCalled();
  });

  it("falls back from Hydrogen to Flash-Lite, then to a template, when numbers don't check out", async () => {
    await seedTwoAthletes(5);
    const invented = JSON.stringify({ verdict: "Ana is better.", evidence: ["She scored 99 goals."], caveat: "" });
    model.mockResolvedValue(reply(invented));
    const body = await (await postSearch("Who's better, Ana Alpha or Ben Beta?")).json();
    expect(body.sentence.map((s: { t: string }) => s.t).join("")).toContain("Here are the numbers side by side.");
    expect(body.widget.kind).toBe("compare");
    // one retry per tier: 2 Hydrogen calls then 2 Flash-Lite calls
    expect(model).toHaveBeenCalledTimes(4);
    expect(model.mock.calls.map((c) => c[0].model)).toEqual(["gemini-4-hydrogen", "gemini-4-hydrogen", "gemini-3.5-flash-lite", "gemini-3.5-flash-lite"]);
  });

  it("uses Flash-Lite with the same table when Hydrogen times out", async () => {
    await seedTwoAthletes(5);
    model.mockRejectedValueOnce(new GeminiCallError("timeout", "slow")).mockResolvedValueOnce(reply(good));
    const body = await (await postSearch("Who's better, Ana Alpha or Ben Beta?")).json();
    expect(body.kind).toBe("judgment");
    expect(model.mock.calls.map((c) => c[0].model)).toEqual(["gemini-4-hydrogen", "gemini-3.5-flash-lite"]);
  });

  it("shows the limit message and keeps the numbers when Gemini is unavailable", async () => {
    await seedTwoAthletes(5);
    await fillDailyCap();
    const body = await (await postSearch("Who's better, Ana Alpha or Ben Beta?")).json();
    expect(body.kind).toBe("limit");
    expect(body.widget.kind).toBe("compare");
    expect(body.judgmentAvailable).toBe(false);
    expect(body.chips.some((c: string) => /better/i.test(c))).toBe(false);
    expect(model).not.toHaveBeenCalled();
  });

  it("asks who is meant when no athletes are named", async () => {
    await seedTwoAthletes(5);
    const body = await (await postSearch("Who's better?")).json();
    expect(body.kind).toBe("clarify");
    expect(model).not.toHaveBeenCalled();
  });

  it("never runs on a shared link (router only)", async () => {
    await seedTwoAthletes(5);
    const { answerQuestion } = await import("@/lib/ai-search/orchestrator");
    const { response } = await answerQuestion("Who's better, Ana Alpha or Ben Beta?", [], "link", { routerOnly: true });
    expect(response.kind).toBe("decline");
    expect(model).not.toHaveBeenCalled();
  });
});
