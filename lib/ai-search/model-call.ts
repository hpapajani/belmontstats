import { GoogleGenAI } from "@google/genai";
import type { TierConfig } from "./models";

export class GeminiCallError extends Error {
  constructor(
    public readonly kind: "rate_limited" | "timeout" | "empty" | "error",
    message: string,
  ) {
    super(message);
    this.name = "GeminiCallError";
  }
}

export interface ModelCallResult {
  text: string;
  tokensIn: number;
  tokensOut: number;
  thoughtTokens: number;
  ms: number;
}

let client: GoogleGenAI | undefined;
function getClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) throw new GeminiCallError("error", "GEMINI_API_KEY is not set");
  client ??= new GoogleGenAI({ apiKey });
  return client;
}

export function isRateLimit(e: unknown): boolean {
  const err = e as { status?: unknown; code?: unknown; message?: unknown } | null;
  if (!err) return false;
  if (err.status === 429 || err.code === 429) return true;
  const msg = typeof err.message === "string" ? err.message : "";
  return /\b429\b|RESOURCE_EXHAUSTED|quota/i.test(msg);
}

function extractText(steps: unknown[]): string {
  let out = "";
  for (const step of steps) {
    const s = step as { type?: unknown; content?: unknown[] };
    if (s?.type !== "model_output") continue;
    for (const part of s.content ?? []) {
      const p = part as { type?: unknown; text?: unknown };
      if (p.type === "text" && typeof p.text === "string") out += p.text;
    }
  }
  return out.trim();
}

/**
 * One single-shot Gemini request: no tools, no history, JSON-only output,
 * a hard abort timeout. A response with no text is a failure
 * (AI-SEARCH-PLAN.md, "Thinking limit" rule 3). Never retries a 429.
 */
export async function callModel(
  cfg: TierConfig,
  systemInstruction: string,
  input: string,
  schema?: Record<string, unknown>,
): Promise<ModelCallResult> {
  const started = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), cfg.timeoutMs);
  try {
    const interaction = await getClient().interactions.create(
      {
        model: cfg.model,
        input,
        system_instruction: systemInstruction,
        store: false,
        generation_config: {
          max_output_tokens: cfg.maxOutputTokens,
          thinking_level: cfg.thinkingLevel,
        },
        ...(schema
          ? { response_format: { type: "text" as const, mime_type: "application/json" as const, schema } }
          : {}),
      } as Parameters<GoogleGenAI["interactions"]["create"]>[0] & { stream?: false },
      { fetchOptions: { signal: controller.signal } },
    );
    const text = extractText(interaction.steps as unknown[]);
    const usage = (interaction as { usage?: Record<string, number | undefined> }).usage ?? {};
    const result: ModelCallResult = {
      text,
      tokensIn: usage.total_input_tokens ?? 0,
      tokensOut: usage.total_output_tokens ?? 0,
      thoughtTokens: usage.total_thought_tokens ?? 0,
      ms: Date.now() - started,
    };
    logCall(cfg, result, text.length > 0 ? "ok" : "empty");
    if (text.length === 0) throw new GeminiCallError("empty", "Model returned no text");
    return result;
  } catch (e) {
    if (e instanceof GeminiCallError) throw e;
    if (controller.signal.aborted) {
      logCall(cfg, { text: "", tokensIn: 0, tokensOut: 0, thoughtTokens: 0, ms: Date.now() - started }, "timeout");
      throw new GeminiCallError("timeout", "Model call timed out");
    }
    if (isRateLimit(e)) throw new GeminiCallError("rate_limited", "Gemini quota reached");
    throw new GeminiCallError("error", e instanceof Error ? e.message : "Gemini call failed");
  } finally {
    clearTimeout(timer);
  }
}

/** Per-call usage line for tuning caps and the cost estimate (thoughtsTokenCount included). */
function logCall(cfg: TierConfig, r: ModelCallResult, outcome: string): void {
  if (process.env.NODE_ENV === "test") return;
  console.info(
    `[ai-search] model=${cfg.model} outcome=${outcome} ms=${r.ms} in=${r.tokensIn} out=${r.tokensOut} thoughts=${r.thoughtTokens}`,
  );
}
