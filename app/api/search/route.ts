import { NextRequest, NextResponse } from "next/server";
import { after } from "next/server";
import { assertNotRateLimited, searchRule } from "@/lib/auth/rate-limit";
import { getClientIpFromHeaders } from "@/lib/http/client-ip";
import { toErrorResponse } from "@/lib/errors";
import { answerQuestion } from "@/lib/ai-search/orchestrator";
import { logFallthrough } from "@/lib/ai-search/fallthrough";
import { MAX_QUESTION_LENGTH, type SearchRequestBody } from "@/lib/ai-search/types";

function parseBody(body: unknown): SearchRequestBody | null {
  if (typeof body !== "object" || body === null) return null;
  const { question, context } = body as Record<string, unknown>;
  if (typeof question !== "string" || question.trim().length === 0) return null;
  return { question: question.trim().slice(0, MAX_QUESTION_LENGTH), context: Array.isArray(context) ? (context as SearchRequestBody["context"]) : undefined };
}

/** Runs `work` after the response is sent. Outside a Next request (unit tests) it just runs it. */
function afterResponse(work: () => Promise<void>): void {
  try {
    after(work);
  } catch {
    void work();
  }
}

/**
 * AI search API (AI-SEARCH-PLAN.md section 3): the code router answers most
 * questions from the database; Gemini is only used for unmatched questions
 * (a small classifier) and judgment questions, behind caps and a breaker.
 */
export async function POST(request: NextRequest): Promise<NextResponse> {
  const body = parseBody(await request.json().catch(() => null));
  if (!body) {
    return NextResponse.json({ error: "BadRequest", message: "Malformed request body" }, { status: 400 });
  }

  try {
    const ip = getClientIpFromHeaders(request.headers);
    await assertNotRateLimited("search", ip, searchRule);
    const { response, fallthrough } = await answerQuestion(body.question, body.context, ip);
    if (fallthrough) afterResponse(() => logFallthrough(fallthrough));
    return NextResponse.json(response);
  } catch (error) {
    const { status, body: errorBody } = toErrorResponse(error);
    return NextResponse.json(errorBody, { status });
  }
}
