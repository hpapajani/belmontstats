import { leaderColumns, statsForShape } from "@/lib/stats/definitions";
import {
  answerShape,
  compareNonFlat,
  loadAthleteTeams,
  loadSide,
  loadSidePair,
  needsNonFlat,
  pickTeamPair,
  resolveAmbiguousPartner,
  declineAnswer,
  type AthleteSide,
  type Deps,
  type TeamStats,
} from "./answers";
import { JUDGMENT_TTL_MS, getCachedJson, setCachedJson } from "./cache";
import { candidateChips, compareChips, defaultChips, finalizeChips } from "./chips";
import {
  getAvailability,
  recordGeminiFailure,
  recordGeminiSuccess,
  reserveQuestion,
} from "./limits";
import { GeminiCallError, callModel } from "./model-call";
import { JUDGMENT_FALLBACK_CONFIG, TIER_CONFIG, type TierConfig } from "./models";
import type { IndexAthlete, IndexTeam, NameIndex } from "./name-index";
import type { Parsed } from "./router";
import { b, buildCompareAthletes, t } from "./templates";
import { TRACKED_PHRASE_RULE, ensureTrackedPhrase } from "./tracked-phrase";
import type { TeamScheduleData } from "@/lib/db/public-reads";
import {
  LIMIT_DETAIL,
  LIMIT_MESSAGE,
  type Answer,
  type CompareWidget,
  type Seg,
} from "./types";

// ------------------------------------------------------------ prompt

export const JUDGMENT_SYSTEM_PROMPT = [
  "You compare high school athletes using ONLY the JSON table you are given. Never use outside knowledge and never invent a number.",
  "Rules:",
  "1. Judge each athlete against their own team average and their rank on the team (per-game rates), not raw totals alone.",
  "2. Cite at most three numbers, copied exactly from the table.",
  "3. If the two athletes play different sports, or the sample is small, say so in the caveat. Sports cannot be compared fairly on raw counts.",
  "4. Never decide when the table says an athlete lacks enough recorded games.",
  "5. Write plain sentences. No markdown, no headings, no emoji.",
  // Legal audit T1.20: the examples below use the phrase too, because the model copies its examples.
  `6. ${TRACKED_PHRASE_RULE} Put this in the verdict.`,
  'Respond with ONLY JSON: {"verdict": string, "evidence": string[], "caveat": string}. verdict is one sentence naming who is stronger and in what. evidence is one to three short sentences, each using numbers from the table. caveat is one sentence, or an empty string.',
  "Example input: Athlete A (soccer, 0.90 goals per game, team average 0.40, rank 1 of 12) vs Athlete B (soccer, 0.50 goals per game, rank 3 of 12).",
  'Example output: {"verdict":"In stats tracked, Athlete A is the stronger scorer.","evidence":["Athlete A scores 0.90 goals per game against a team average of 0.40.","Athlete B scores 0.50 per game and ranks 3 of 12."],"caveat":"Both played enough games for a fair comparison."}',
  "Example input: Athlete C (soccer) vs Athlete D (track, no per-game rate).",
  'Example output: {"verdict":"In stats tracked, these two play different sports, so there is no fair winner.","evidence":["Athlete C ranks 2 of 14 on the team."],"caveat":"Track results are times, not counts, so they cannot be lined up with soccer stats."}',
].join("\n");

const OUTPUT_SCHEMA = {
  type: "object",
  properties: {
    verdict: { type: "string" },
    evidence: { type: "array", items: { type: "string" } },
    caveat: { type: "string" },
  },
  required: ["verdict", "evidence", "caveat"],
};

export interface PreparedTable {
  question: string;
  athletes: Array<{
    name: string;
    team: string;
    gamesPlayed: number;
    gamesWithStats: number;
    totals: Record<string, number> | null;
    perGame: Record<string, number>;
    teamAveragePerGame: Record<string, number>;
    rankOnTeam: Record<string, number>;
    teamSize: number;
  }>;
  sameSport: boolean;
}

const round2 = (n: number) => Number(n.toFixed(2));
const roundMap = (m: Record<string, number>) => Object.fromEntries(Object.entries(m).map(([k, v]) => [k, round2(v)]));

export function prepareTable(question: string, a: AthleteSide, c: AthleteSide): PreparedTable {
  const side = (s: AthleteSide) => ({
    name: s.name,
    team: s.teamLabel,
    gamesPlayed: s.gamesPlayed,
    gamesWithStats: s.gamesRecorded,
    totals: s.totals,
    perGame: roundMap(s.perGame),
    teamAveragePerGame: roundMap(s.teamAvgPerGame),
    rankOnTeam: s.rankOnTeam,
    teamSize: s.teamSize,
  });
  return { question, athletes: [side(a), side(c)], sameSport: a.sport === c.sport };
}

// ------------------------------------------------------ number check

/** Every number in the prepared data, flattened. */
export function collectNumbers(value: unknown, out: Set<number> = new Set()): Set<number> {
  if (typeof value === "number" && Number.isFinite(value)) out.add(value);
  else if (Array.isArray(value)) value.forEach((v) => collectNumbers(v, out));
  else if (value && typeof value === "object") Object.values(value).forEach((v) => collectNumbers(v, out));
  return out;
}

export function extractNumbers(text: string): number[] {
  return [...text.matchAll(/(?<![\w.])(\d+(?:\.\d+)?|\.\d+)/g)].map((m) => Number(m[1]));
}

/** True when every number in `text` appears in the prepared data (allowing rounding and percent forms). */
export function numbersAppearIn(text: string, allowed: Set<number>): boolean {
  const near = (x: number, y: number) => Math.abs(x - y) < 0.0051;
  for (const n of extractNumbers(text)) {
    let ok = false;
    for (const a of allowed) {
      if (near(a, n) || near(a * 100, n)) {
        ok = true;
        break;
      }
    }
    if (!ok) return false;
  }
  return true;
}

export interface JudgmentOutput {
  verdict: string;
  evidence: string[];
  caveat: string;
}

/** Parses the model's JSON and checks the shape and every number. Returns null when it fails any check. */
export function validateJudgment(raw: string, table: PreparedTable): JudgmentOutput | null {
  let parsed: unknown;
  try {
    const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)```/);
    parsed = JSON.parse((fenced ? fenced[1]! : raw).trim());
  } catch {
    return null;
  }
  const o = parsed as Partial<JudgmentOutput> | null;
  if (!o || typeof o.verdict !== "string" || !o.verdict.trim()) return null;
  if (!Array.isArray(o.evidence) || o.evidence.some((e) => typeof e !== "string")) return null;
  const caveat = typeof o.caveat === "string" ? o.caveat : "";
  const out: JudgmentOutput = { verdict: o.verdict.trim(), evidence: o.evidence.slice(0, 3).map((e) => e.trim()), caveat: caveat.trim() };
  const allowed = collectNumbers(table);
  const text = [out.verdict, ...out.evidence, out.caveat].join(" ");
  if (text.length > 900) return null;
  if (!numbersAppearIn(text, allowed)) return null;
  // Legal audit T1.21: safety net in case the model skipped the "stats tracked" phrase.
  out.verdict = ensureTrackedPhrase(out.verdict);
  return out;
}

// ------------------------------------------------------------- flow

export interface JudgmentBudget {
  /** The classifier already counted this question against the daily cap. */
  alreadyCounted: boolean;
}

function sidesWidget(a: AthleteSide, c: AthleteSide, sameShape: boolean): CompareWidget | null {
  const columns = sameShape ? statsForShape(a.shape).filter((d) => d.kind === "count" || d.kind === "ratio") : [];
  return buildCompareAthletes(a, c, columns, sameShape).widget;
}

/** Same-athlete "which sport is this person better at": one side per team. */
function sportsWidget(a: AthleteSide, c: AthleteSide): CompareWidget {
  const stat = (s: AthleteSide) => leaderColumns(s.shape)[0];
  const rows: CompareWidget["rows"] = [];
  const g = (s: AthleteSide) => `${s.gamesRecorded} of ${s.gamesPlayed}`;
  rows.push({ label: "Games with stats", a: g(a), b: g(c), aBest: false, bBest: false });
  const sa = stat(a);
  const sc = stat(c);
  if (sa && sc && a.coverageOk && c.coverageOk) {
    const rank = (s: AthleteSide, k: string) => `${s.rankOnTeam[k] ?? "-"} of ${s.teamSize}`;
    rows.push({ label: "Rank on team", a: rank(a, sa.key), b: rank(c, sc.key), aBest: (a.rankOnTeam[sa.key] ?? 99) < (c.rankOnTeam[sc.key] ?? 99), bBest: (c.rankOnTeam[sc.key] ?? 99) < (a.rankOnTeam[sa.key] ?? 99) });
    const f = (v: number) => v.toFixed(2).replace(/^0\./, ".");
    rows.push({ label: "Main stat per game", a: `${f(a.perGame[sa.key] ?? 0)} ${sa.label}`, b: `${f(c.perGame[sc.key] ?? 0)} ${sc.label}`, aBest: false, bBest: false });
  }
  return {
    kind: "compare",
    title: `${a.name}: ${a.teamLabel} and ${c.teamLabel}`,
    head: [{ name: a.teamLabel }, { name: c.teamLabel }],
    rows,
    coverage:
      a.coverageOk && c.coverageOk
        ? `Stats recorded for ${g(a)} games in ${a.teamLabel} and ${g(c)} in ${c.teamLabel}.`
        : `${[a, c].filter((s) => !s.coverageOk).map((s) => `${s.teamLabel}: stats for ${g(s)} games`).join(". ")}. At least 70% of games, and at least 5, are needed.`,
  };
}

function clarifyJudgment(index: NameIndex): Answer {
  const base = declineAnswer(index);
  return {
    ...base,
    kind: "clarify",
    sentence: [t("Who do you want to compare?")],
    chips: finalizeChips([...compareChips(index), ...defaultChips(index)], index, null, true),
  };
}

function limitAnswer(widget: CompareWidget | null, index: NameIndex, chips: string[]): Answer {
  return {
    kind: "limit",
    sentence: [t(LIMIT_MESSAGE)],
    detail: LIMIT_DETAIL,
    widget,
    source: null,
    shareQuery: null,
    chips,
    context: null,
  };
}

function judgmentSentence(j: JudgmentOutput): Seg[] {
  const segs: Seg[] = [b(j.verdict)];
  const rest = [...j.evidence, j.caveat].filter((x) => x.length > 0).join(" ");
  if (rest) segs.push(t(` ${rest}`));
  return segs;
}

/**
 * The judgment path (AI-SEARCH-PLAN.md section 6b): resolve athletes, gate on
 * coverage in code, pre-fetch the table, then one model call (Hydrogen, then
 * Flash-Lite, then a template), with every number checked against the table.
 */
export async function answerJudgment(p: Parsed, question: string, deps: Deps, ip: string, budget: JudgmentBudget): Promise<Answer> {
  const { index } = deps;
  let a: AthleteSide;
  let c: AthleteSide;
  let sameShape: boolean;
  let mode: "athletes" | "sports";
  let cacheKey: string;
  let primaryTeamId: string;

  if (p.athletes.length === 1 && p.ambiguousAthletes.length > 1) {
    const r = await resolveAmbiguousPartner(p, index);
    if (r && "ask" in r) return r.ask;
    if (r) p = { ...p, athletes: r.athletes, ambiguousAthletes: [] };
  }

  if (p.athletes.length >= 2) {
    // time-and-mark sports (track, cross country) and mixed pairs are answered in code, no model call
    const picked = await pickTeamPair(p.athletes[0]!, p.athletes[1]!, index);
    if (picked && needsNonFlat(picked[0], picked[1])) {
      const [tx, ty] = picked;
      const athletes = p.athletes.slice(0, 2);
      const built = await compareNonFlat(athletes[0]!, athletes[1]!, tx, ty);
      const ctx = { shape: "judgment" as const, teamId: tx.id, athleteIds: athletes.map((x) => x.id) };
      return {
        kind: "router",
        sentence: built.sentence,
        widget: built.widget,
        source: { label: `${tx.label} results`, href: `/team/${tx.id}` },
        shareQuery: null,
        chips: finalizeChips(candidateChips({ shape: "judgment", team: index.teamById(tx.id) ?? tx, athletes, judgmentAvailable: deps.judgmentAvailable }, index), index, ctx, deps.judgmentAvailable),
        context: ctx,
      };
    }
    const pair = await loadSidePair(p.athletes[0]!, p.athletes[1]!, index);
    if (!pair) return clarifyJudgment(index);
    ({ a, c, sameShape } = pair);
    mode = "athletes";
    cacheKey = `judg:${[a.athleteId, c.athleteId].sort().join(":")}`;
    primaryTeamId = a.teamId;
  } else if (p.athletes.length === 1) {
    const person = p.athletes[0]!;
    const teams = await loadAthleteTeams(person.id, index);
    const distinct: IndexTeam[] = [];
    for (const tm of teams) if (!distinct.some((x) => x.sport === tm.sport)) distinct.push(tm);
    if (distinct.length < 2) {
      // one sport only: nothing to weigh against, so show the player's own season instead
      const only = await answerShape({ ...p, shape: "player", ambiguousTeams: [], needsTeam: false }, question, deps);
      const lead: Seg = t(distinct[0] ? `${person.name} only has results in ${distinct[0].label}, so there is no second sport to compare. ` : "");
      return { ...only, sentence: [lead, ...only.sentence], shareQuery: null };
    }
    if (needsNonFlat(distinct[0]!, distinct[1]!)) {
      const [r0, r1] = distinct;
      const mixed = await compareNonFlat(person, person, r0!, r1!);
      const ctx = { shape: "judgment" as const, teamId: r0!.id, athleteIds: [person.id] };
      return {
        kind: "router",
        sentence: [t(`${person.name} plays ${r0!.label} and ${r1!.label}, which are scored differently, so there is no fair way to say which is better. Here is what is recorded for each.`)],
        widget: mixed.widget,
        source: { label: "Athlete page", href: `/athlete/${person.id}` },
        shareQuery: null,
        chips: finalizeChips(candidateChips({ shape: "judgment", team: index.teamById(r0!.id) ?? r0!, judgmentAvailable: deps.judgmentAvailable }, index), index, ctx, deps.judgmentAvailable),
        context: ctx,
      };
    }
    const cache = new Map<string, { stats: TeamStats; schedule: TeamScheduleData }>();
    [a, c] = await Promise.all([loadSide(person, distinct[0]!, cache), loadSide(person, distinct[1]!, cache)]);
    sameShape = a.shape === c.shape;
    mode = "sports";
    cacheKey = `judg:${person.id}:${[a.teamId, c.teamId].sort().join(":")}`;
    primaryTeamId = a.teamId;
  } else {
    return clarifyJudgment(index);
  }

  const widget = mode === "athletes" ? sidesWidget(a, c, sameShape) : sportsWidget(a, c);
  const ctxEntry = { shape: "judgment" as const, teamId: primaryTeamId, athleteIds: mode === "athletes" ? [a.athleteId, c.athleteId] : [p.athletes[0]!.id] };
  const athletesForChips: IndexAthlete[] = mode === "athletes" ? p.athletes.slice(0, 2) : [];
  const chipsFor = (judgmentAvailable: boolean) =>
    finalizeChips(
      candidateChips({ shape: "judgment", team: index.teamById(primaryTeamId), athletes: athletesForChips, judgmentAvailable }, index),
      index,
      ctxEntry,
      judgmentAvailable,
    );
  const source = { label: `${a.teamLabel} season stats`, href: `/team/${primaryTeamId}` };

  // 1. coverage gate, in code: no model call at all
  if (!a.coverageOk || !c.coverageOk) {
    const short = [a, c].filter((s) => !s.coverageOk);
    const label = (s: AthleteSide) => (mode === "sports" ? `${s.name}'s ${s.teamLabel} games` : `${s.name}'s games`);
    return {
      kind: "router",
      sentence: [
        t("I can't make a fair call yet. Stats are recorded for "),
        b(`${a.gamesRecorded} of ${a.gamesPlayed}`),
        t(` of ${label(a)} and `),
        b(`${c.gamesRecorded} of ${c.gamesPlayed}`),
        t(` of ${label(c)}, so ${short.length === 2 ? "neither has" : `${short[0]!.name}${mode === "sports" ? "'s " + short[0]!.teamLabel : ""} has`} enough to compare.`),
      ],
      widget,
      source,
      shareQuery: null,
      chips: chipsFor(deps.judgmentAvailable),
      context: ctxEntry,
    };
  }

  // 2. cached judgment (24 hours, cleared when stats change)
  const cached = await getCachedJson<Answer>(cacheKey, JUDGMENT_TTL_MS);
  if (cached) return { ...cached, chips: chipsFor(deps.judgmentAvailable) };

  // 3. availability and budget
  const avail = await getAvailability(ip);
  const template = (note: string): Answer => ({
    kind: "router",
    sentence: [t(`Here are the numbers side by side. ${note}`)],
    widget,
    source,
    shareQuery: null,
    chips: chipsFor(false),
    context: ctxEntry,
  });
  if (!avail.geminiOk) return limitAnswer(widget, index, chipsFor(false));

  const reserved = await reserveQuestion(ip, avail.judgmentAvailable ? "judgment" : "lookup", { alreadyCounted: budget.alreadyCounted });
  if (reserved === "cap" || reserved === "breaker" || reserved === "ip_failures") return limitAnswer(widget, index, chipsFor(false));

  const table = prepareTable(question, a, c);
  const input = JSON.stringify(table);
  const tiers: TierConfig[] = reserved === null && avail.judgmentAvailable ? [TIER_CONFIG.judgment, JUDGMENT_FALLBACK_CONFIG] : [JUDGMENT_FALLBACK_CONFIG];

  for (const [i, cfg] of tiers.entries()) {
    // one retry on an empty or number-checked-out answer, never on a 429
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const res = await callModel(cfg, JUDGMENT_SYSTEM_PROMPT, input, OUTPUT_SCHEMA);
        const out = validateJudgment(res.text, table);
        if (!out) {
          if (process.env.NODE_ENV !== "test") console.info(`[ai-search] judgment check failed model=${cfg.model} attempt=${attempt}`);
          continue;
        }
        await recordGeminiSuccess();
        const answer: Answer = {
          kind: "judgment",
          sentence: judgmentSentence(out),
          widget,
          source,
          shareQuery: null,
          chips: chipsFor(deps.judgmentAvailable),
          context: ctxEntry,
        };
        await setCachedJson(cacheKey, answer);
        if (process.env.NODE_ENV !== "test") console.info(`[ai-search] judgment tier=${i === 0 && tiers.length === 2 ? "judgment" : "lookup"} fellBack=${i > 0}`);
        return answer;
      } catch (e) {
        const kind = e instanceof GeminiCallError ? e.kind : "error";
        await recordGeminiFailure(ip, kind === "rate_limited" ? "rate_limited" : "other");
        if (kind === "rate_limited") break;
        if (kind === "timeout") break; // timeouts fall to the next tier, not a retry
        if (kind === "error") break;
        // "empty": retry once on the same tier
      }
    }
  }
  return template("Ask again later for a written comparison.");
}

