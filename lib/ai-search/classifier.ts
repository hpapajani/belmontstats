import { callModel, GeminiCallError } from "./model-call";
import { TIER_CONFIG } from "./models";
import type { ClassifierOutput } from "./router";

/**
 * Stage 1b (AI-SEARCH-PLAN.md section 3): only for questions the code router
 * could not match. One small Flash-Lite call that maps the question to a known
 * shape or "none". The model never writes the answer; its output is re-checked
 * against the shape list, stat definitions and name index before use.
 */
export const CLASSIFIER_SYSTEM_PROMPT = [
  "You map a question about a high school's sports to one question shape. You do not answer it.",
  "Shapes: record (a team's win-loss record), last (result of a team's most recent game or a game against a named opponent), next (upcoming games), results (all results this season), leaders (who leads a team in a stat, or one athlete's stat), compare (compare two named athletes or two teams, including the boys and girls teams of one sport), roster (who is on a team), multi (athletes on more than one sport), player (one athlete's own stats, profile or results), judgment (who is better, which sport is better for an athlete), none (anything else, such as predictions, opinions, other schools, or unrelated topics).",
  'Respond with ONLY JSON like {"shape":"leaders","team":"boys soccer","stat":"goals","athletes":[],"opponent":""}. Copy team, athlete and opponent names exactly as written in the question. Leave a field empty when the question does not name it. Use shape "none" when no shape fits.',
].join("\n");

const SCHEMA = {
  type: "object",
  properties: {
    shape: { type: "string" },
    team: { type: "string" },
    stat: { type: "string" },
    athletes: { type: "array", items: { type: "string" } },
    opponent: { type: "string" },
  },
  required: ["shape"],
};

export interface ClassifyResult {
  output: ClassifierOutput | null;
  /** The model call failed (not "none"): the caller records a failure. */
  failure: "rate_limited" | "other" | null;
}

/** Parses and sanity-checks the classifier's JSON. Pure, so it is unit tested. */
export function parseClassifierJson(raw: string): ClassifierOutput | null {
  try {
    const o = JSON.parse(raw.trim()) as Record<string, unknown>;
    if (typeof o.shape !== "string" || o.shape === "none") return null;
    const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim().slice(0, 80) : undefined);
    const athletes = Array.isArray(o.athletes) ? o.athletes.filter((x): x is string => typeof x === "string").map((x) => x.trim().slice(0, 80)).filter(Boolean).slice(0, 3) : undefined;
    return { shape: o.shape, team: str(o.team), stat: str(o.stat), athletes, opponent: str(o.opponent) };
  } catch {
    return null;
  }
}

export async function classifyQuestion(question: string): Promise<ClassifyResult> {
  try {
    const res = await callModel(TIER_CONFIG.lookup, CLASSIFIER_SYSTEM_PROMPT, question, SCHEMA);
    return { output: parseClassifierJson(res.text), failure: null };
  } catch (e) {
    const kind = e instanceof GeminiCallError ? e.kind : "error";
    return { output: null, failure: kind === "rate_limited" ? "rate_limited" : "other" };
  }
}
