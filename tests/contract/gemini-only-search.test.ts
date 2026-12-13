import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { db } from "@/lib/db/client";
import { rateLimitBucket } from "@/schema";
import { invalidateNameIndex } from "@/lib/ai-search/name-index";
import { CAPS, pacificDay } from "@/lib/ai-search/limits";
import { AISearchUnavailableError } from "@/lib/errors";
import { resetDb } from "../helpers/db";
import { seedGame } from "../helpers/seed";

// Gemini itself is replaced by a fake, so these tests never spend quota.
vi.mock("@/lib/ai-search/gemini", () => ({ askGemini: vi.fn() }));

import { askGemini } from "@/lib/ai-search/gemini";
import { POST } from "@/app/api/search/route";

vi.setConfig({ testTimeout: 120_000, hookTimeout: 120_000 });

const gemini = vi.mocked(askGemini);

function postSearch(question: string, ip = "9.9.9.9"): Promise<Response> {
  return POST(
    new NextRequest("http://localhost/api/search", {
      method: "POST",
      headers: { "x-forwarded-for": ip },
      body: JSON.stringify({ question }),
    }),
  );
}

describe("Gemini-only search (SEARCH_MODE=gemini)", () => {
  beforeEach(async () => {
    vi.stubEnv("SEARCH_MODE", "gemini");
    await resetDb();
    invalidateNameIndex();
    gemini.mockReset();
    await seedGame({ sport: "soccer", gender: "girls", opponent: "Watertown", date: "2026-10-10" });
  });
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("sends even a question the router could answer to Gemini, and returns its Markdown", async () => {
    gemini.mockResolvedValue("**Girls soccer** is 0-0 so far.\n\n| Game | Result |\n|---|---|\n| Watertown | - |");
    const body = await (await postSearch("Girls soccer record")).json();
    expect(gemini).toHaveBeenCalledTimes(1);
    expect(body.kind).toBe("ai");
    expect(body.markdown).toContain("**Girls soccer**");
    expect(body.shareQuery).toBe("Girls soccer record");
  });

  it("strips a ```markdown fence Gemini wraps around its reply", async () => {
    gemini.mockResolvedValue("```markdown\nHello **there**\n```");
    const body = await (await postSearch("Hi")).json();
    expect(body.markdown).toBe("Hello **there**");
  });

  it("answers a repeated question from the cache without calling Gemini again", async () => {
    gemini.mockResolvedValue("Cached answer");
    await postSearch("Girls soccer results");
    await postSearch("Girls soccer results");
    expect(gemini).toHaveBeenCalledTimes(1);
  });

  it("shows the limit message and does not call Gemini once the daily cap is reached", async () => {
    await db
      .insert(rateLimitBucket)
      .values({ key: "gem:day", windowStart: new Date(`${pacificDay(Date.now())}T00:00:00.000Z`), count: CAPS.dailyGeminiQuestions })
      .onConflictDoUpdate({ target: [rateLimitBucket.key, rateLimitBucket.windowStart], set: { count: CAPS.dailyGeminiQuestions } });
    const body = await (await postSearch("Boys soccer record")).json();
    expect(body.kind).toBe("limit");
    expect(gemini).not.toHaveBeenCalled();
  });

  it("returns a 502 when Gemini fails", async () => {
    gemini.mockRejectedValue(new AISearchUnavailableError());
    const res = await postSearch("Girls soccer record");
    expect(res.status).toBe(502);
  });

  it("goes back to the router design when SEARCH_MODE=router", async () => {
    vi.stubEnv("SEARCH_MODE", "router");
    const body = await (await postSearch("Girls soccer record")).json();
    expect(body.kind).toBe("router");
    expect(gemini).not.toHaveBeenCalled();
  });
});
