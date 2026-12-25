import { assertNotRateLimited, geminiSearchRule } from "@/lib/auth/rate-limit";
import { answerWithGemini } from "./gemini-answer";
import { getSearchMode } from "./search-mode";
import { answerShape, declineAnswer, looksLikePersonName, playerNotFoundAnswer, type Deps } from "./answers";
import { ANSWER_TTL_MS, getCachedJson, setCachedJson } from "./cache";
import { classifyQuestion } from "./classifier";
import { maskQuestion } from "./fallthrough";
import { contextSignature, sanitizeContext } from "./follow-up";
import { answerJudgment } from "./judgment";
import { getAvailability, recordGeminiFailure, recordGeminiSuccess, reserveQuestion } from "./limits";
import { getNameIndex } from "./name-index";
import { normalizeQuestion, parsedFromClassifier, routeQuestion } from "./router";
import {
  LIMIT_DETAIL,
  LIMIT_MESSAGE,
  MAX_QUESTION_LENGTH,
  type Answer,
  type SearchApiResponse,
} from "./types";

export interface FallthroughEntry {
  maskedText: string | null;
  shape: string;
  declined: boolean;
}

export interface OrchestratorResult {
  response: SearchApiResponse;
  /** Set when the code router could not match the question. The caller logs it after responding. */
  fallthrough: FallthroughEntry | null;
}

/**
 * The whole search pipeline. In the default "gemini" mode every question goes to
 * Gemini (gemini-answer.ts). In "router" mode (AI-SEARCH-PLAN.md section 3):
 *   1. router (no API call)  1b. classifier (only unmatched questions)
 *   2. judgment shapes -> Gemini  3. fixed decline  4. number check (inside judgment)
 * `routerOnly` is the shareable-link path: it never calls Gemini.
 */
export async function answerQuestion(
  rawQuestion: string,
  rawContext: unknown,
  ip: string,
  opts: { routerOnly?: boolean } = {},
): Promise<OrchestratorResult> {
  const question = rawQuestion.trim().slice(0, MAX_QUESTION_LENGTH);
  // independent work runs together: name index, context check, availability
  const [index, ctx, availability] = await Promise.all([
    getNameIndex(),
    sanitizeContext(rawContext),
    getAvailability(ip),
  ]);
  const judgmentAvailable = availability.judgmentAvailable;
  const deps: Deps = { index, judgmentAvailable };
  const wrap = (answer: Answer): SearchApiResponse => ({ ...answer, chips: [], judgmentAvailable });

  // Gemini-only mode (the default): every question goes to Gemini. The router code below is
  // untouched and runs again when SEARCH_MODE=router. `routerOnly` is ignored here, so a shared
  // link is answered by Gemini too (cached for an hour, and covered by the same limits).
  if (getSearchMode() === "gemini") {
    const geminiKey = `ans:g:${normalizeQuestion(question)}|${contextSignature(ctx)}`;
    const hit = await getCachedJson<Answer>(geminiKey, ANSWER_TTL_MS);
    if (hit) return { response: wrap(hit), fallthrough: null };
    const answer = await answerWithGemini(question, ctx, ip, deps);
    if (answer.kind === "ai") await setCachedJson(geminiKey, answer);
    return { response: wrap(answer), fallthrough: null };
  }

  const cacheKey = `ans:${normalizeQuestion(question)}|${contextSignature(ctx)}`;
  const cached = await getCachedJson<Answer>(cacheKey, ANSWER_TTL_MS);
  if (cached) return { response: wrap(cached), fallthrough: null };

  const parsed = routeQuestion(question, index, ctx);

  if (parsed) {
    if (parsed.shape === "judgment") {
      if (opts.routerOnly) return { response: wrap(declineAnswer(index)), fallthrough: null };
      const answer = await answerJudgment(parsed, question, deps, ip, { alreadyCounted: false });
      return { response: wrap(answer), fallthrough: null };
    }
    const answer = await answerShape(parsed, question, deps);
    if (answer.kind === "router" && answer.shareQuery) await setCachedJson(cacheKey, answer);
    return { response: wrap(answer), fallthrough: null };
  }

  // ---- no known shape ----
  const masked = maskQuestion(question, index);
  if (opts.routerOnly) {
    return { response: wrap(declineAnswer(index)), fallthrough: null };
  }

  // A bare name that matches nobody is answered here, with no model call.
  if (looksLikePersonName(question, index)) {
    return {
      response: wrap(playerNotFoundAnswer(question)),
      fallthrough: { maskedText: masked, shape: "player", declined: true },
    };
  }

  // only Gemini-bound questions count toward the tight hourly limit; throws RateLimitedError (429)
  await assertNotRateLimited("search-gemini", ip, geminiSearchRule);
  const denied = await reserveQuestion(ip, "lookup");
  if (denied === "cap" || denied === "breaker" || denied === "ip_failures") {
    const limited: Answer = {
      kind: "limit",
      sentence: [{ t: LIMIT_MESSAGE }],
      detail: LIMIT_DETAIL,
      widget: null,
      source: null,
      shareQuery: null,
      chips: [],
      context: null,
    };
    return { response: { ...wrap(limited), judgmentAvailable: false }, fallthrough: null };
  }

  const { output, failure } = await classifyQuestion(question);
  if (failure) await recordGeminiFailure(ip, failure);
  else await recordGeminiSuccess();

  const fromModel = output ? parsedFromClassifier(output, index, ctx) : null;
  if (!fromModel) {
    return {
      response: wrap(declineAnswer(index)),
      fallthrough: { maskedText: masked, shape: output?.shape ?? "none", declined: true },
    };
  }

  const answer =
    fromModel.shape === "judgment"
      ? await answerJudgment(fromModel, question, deps, ip, { alreadyCounted: true })
      : await answerShape(fromModel, question, deps);
  // a classified question has no router pattern, so a shared link to it would only decline
  const notShareable: Answer = { ...answer, shareQuery: null };
  return {
    response: wrap(notShareable),
    fallthrough: { maskedText: masked, shape: fromModel.shape, declined: false },
  };
}
