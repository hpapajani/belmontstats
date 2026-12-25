import { findStatInText, type StatDef } from "@/lib/stats/definitions";
import { allSportsIn, normalize, type IndexAthlete, type IndexOpponent, type IndexTeam, type NameIndex } from "./name-index";
import { PERFORMANCE_WORDS, findEvent, seasonWord, type SeasonWord } from "./events";
import type { ContextEntry, Shape } from "./types";
import type { SportName } from "@/config/school.config";

/** A question matched to one known shape with its entities resolved. Pure data: no database access here. */
export interface Parsed {
  shape: Shape;
  team: IndexTeam | null;
  /** Second team, for team-vs-team comparisons. */
  team2: IndexTeam | null;
  athletes: IndexAthlete[];
  opponent: IndexOpponent | null;
  stat: StatDef | null;
  sports: SportName[];
  /** More than one team fits the sport (boys/girls not given). The answer asks which. */
  ambiguousTeams: IndexTeam[];
  /** A name shared by several athletes: the answer offers them as choices. */
  ambiguousAthletes: IndexAthlete[];
  /** Event names matched for a "fastest 55m dash" style question. */
  event: string[];
  /** "last year" or "this year", when the question says. */
  seasonWord: SeasonWord;
  /** Boys or girls, when the question names one (for events, which have no team to carry it). */
  gender: "boys" | "girls" | null;
  /** The question names no team and context had none either. */
  needsTeam: boolean;
}

const PRONOUN = /\b(their|they|them|his|her|hers|him|that team|that player|this team|this player|he|she|it|the team)\b/i;

const JUDGMENT = /\b(better|best at|which sport|stronger|more valuable)\b/i;
const MULTI = /\b(both|two sports|2 sports|multi[- ]?sport|more than one sport|also plays?|dual[- ]?sport)\b/i;
const COMPARE = /\b(compare|comparison|versus|vs\.?|head to head|side by side)\b/i;
const ROSTER = /\b(roster|rosters|who (is|are|was|were) on|players on|who (plays|played) (for|on))\b/i;
const LEAD = /\b(lead|leads|leader|leaders|leading|most|top|highest|best)\b/i;
const NEXT = /\b(next|upcoming|schedule|schedules)\b|\bwhen (is|are|do|does|will)\b|\bwhat time\b/i;
const LAST = /\b(beat|beaten|defeat|defeated|win|won|lose|lost|tie|tied|draw)\b.*\b(we|us|belmont|marauders|them|they)\b|\b(did|do|have|has)\b.*\b(beat|win|won|lose|lost|tie|tied)\b|\bhow did\b|\b(last|latest|previous|recent) (game|match|result|score)\b|\bscore (of|against|vs)\b|\bplay(ed)? against\b/i;
const RESULTS = /\b(results|scores|games|matches|this season|season results|full season)\b/i;
const OR_WORD = /\b(or|vs\.?|versus|than|compared to|against each other)\b/i;
const PLAYER_WORDS = /\b(stats?|statistics|profile|how is|how's|tell me about|who is|about|info|bio)\b/i;
const GENDER_ONLY = /^\s*(and |what about |how about |now |ok |okay |then )?(the )?(boys|girls)( team)?\s*[?.!]*\s*$/i;
const RECORD = /\b(record|standing|standings|wins|win loss|how (are|is) .* doing)\b/i;

const emptyParsed = (shape: Shape): Parsed => ({
  shape,
  team: null,
  team2: null,
  athletes: [],
  opponent: null,
  stat: null,
  sports: [],
  ambiguousTeams: [],
  ambiguousAthletes: [],
  event: [],
  seasonWord: null,
  gender: null,
  needsTeam: false,
});

/** Most recent context entry that names a team, or an athlete list. */
function contextTeamId(ctx: ContextEntry[]): string | undefined {
  return ctx.find((c) => c.teamId)?.teamId;
}
function contextAthleteIds(ctx: ContextEntry[]): string[] {
  const ids: string[] = [];
  for (const c of ctx) for (const id of c.athleteIds ?? []) if (!ids.includes(id)) ids.push(id);
  return ids;
}


/** Splits "boys soccer vs girls field hockey" style text into two distinct teams, or returns null. */
function resolveTeamPair(text: string, index: NameIndex, m: ReturnType<NameIndex["extract"]>): [IndexTeam, IndexTeam] | null {
  const parts = text.toLowerCase().split(/\bvs\.?\b|\bversus\b|\band\b|\bor\b|\bwith\b|\bcompared to\b|,/);
  const teams: IndexTeam[] = [];
  for (const part of parts) {
    const t = index.extract(part).teams;
    if (t.length === 1 && !teams.some((x) => x.id === t[0]!.id)) teams.push(t[0]!);
  }
  if (teams.length === 2) return [teams[0]!, teams[1]!];
  // "boys or girls soccer": one sport, both genders
  if (m.teams.length === 2 && m.teams[0]!.sport === m.teams[1]!.sport && m.genders.length === 2) return [m.teams[0]!, m.teams[1]!];
  return null;
}

/** "What about girls?" after a team answer: the same sport, the other gender, and the same kind of question. */
function genderFollowUp(text: string, index: NameIndex, ctx: ContextEntry[]): Parsed | null {
  if (!GENDER_ONLY.test(text)) return null;
  const id = contextTeamId(ctx);
  const base = id ? index.teamById(id) : undefined;
  if (!base) return null;
  const want = /girls/i.test(text) ? "girls" : "boys";
  const team = index.data.teams.find((t) => t.sport === base.sport && t.gender === want);
  if (!team) return null;
  const last = ctx.find((c) => c.teamId)?.shape;
  const shape: Shape = last && ["record", "last", "next", "results", "leaders", "roster"].includes(last) ? last : "record";
  const p = emptyParsed(shape);
  p.team = team;
  return p;
}

const NEEDS_TEAM: ReadonlySet<Shape> = new Set(["record", "next", "results", "leaders", "roster"]);

/**
 * The code router (AI-SEARCH-PLAN.md section 3, step 1): maps a question to one
 * of the known shapes and resolves its entities from the name index and the
 * verified follow-up context. Returns null when no shape matches.
 */
export function routeQuestion(text: string, index: NameIndex, ctx: ContextEntry[] = []): Parsed | null {
  const gf = genderFollowUp(text, index, ctx);
  if (gf) return gf;
  const m = index.extract(text);
  const lower = text.toLowerCase();
  const usesPronoun = PRONOUN.test(lower);

  const stat = findStatInText(text);
  let shape: Shape | null = null;

  const athletesNamed = m.athletes.length;
  const ctxAthletes = contextAthleteIds(ctx)
    .map((id) => index.athleteById(id))
    .filter((a): a is IndexAthlete => a !== undefined);

  // two teams side by side ("who is the better team, boys or girls soccer"), never athletes
  const wantsPair = JUDGMENT.test(lower) || COMPARE.test(lower) || OR_WORD.test(lower);
  let teamPair: [IndexTeam, IndexTeam] | null = athletesNamed < 2 && m.teams.length >= 2 && wantsPair ? resolveTeamPair(text, index, m) : null;
  // "boys or girls" with no sport named: the sport of the team we were just talking about
  if (!teamPair && athletesNamed < 2 && m.sport === null && m.genders.length === 2 && wantsPair) {
    const cid = contextTeamId(ctx);
    const base = cid ? index.teamById(cid) : undefined;
    const boys = base ? index.data.teams.find((x) => x.sport === base.sport && x.gender === "boys") : undefined;
    const girls = base ? index.data.teams.find((x) => x.sport === base.sport && x.gender === "girls") : undefined;
    if (boys && girls) teamPair = [boys, girls];
  }

  const events = athletesNamed < 2 && m.teams.length < 2 ? findEvent(text, index.data.events ?? []) : [];

  if (teamPair) shape = "compare";
  else if (events.length > 0 && (PERFORMANCE_WORDS.test(lower) || LEAD.test(lower))) shape = "event";
  else if (JUDGMENT.test(lower)) shape = "judgment";
  else if (MULTI.test(lower) && (allSportsIn(text).length >= 2 || /two sports|2 sports|multi|more than one|dual/.test(lower))) shape = "multi";
  else if (COMPARE.test(lower)) shape = "compare";
  else if (ROSTER.test(lower)) shape = "roster";
  else if (LEAD.test(lower) && (m.teams.length > 0 || stat || ctx.length > 0 || athletesNamed === 0) && !(athletesNamed >= 2)) shape = "leaders";
  else if (athletesNamed === 1 && stat && !NEXT.test(lower) && !LAST.test(lower)) shape = "leaders";
  else if (NEXT.test(lower)) shape = "next";
  else if (LAST.test(lower)) shape = "last";
  else if (RESULTS.test(lower)) shape = "results";
  else if (RECORD.test(lower)) shape = "record";
  else if (m.teams.length > 0 || m.opponents.length > 0) shape = m.opponents.length > 0 ? "last" : "record";

  // a player's name on its own (or with "stats", "how is ... doing") shows the player widget
  if (m.teams.length === 0 && m.opponents.length === 0 && (shape === null || shape === "record" || shape === "results")) {
    if (athletesNamed === 1 && !stat) shape = "player";
    else if (athletesNamed >= 2 && OR_WORD.test(lower)) shape = "compare";
    else if (athletesNamed === 0 && m.ambiguousAthletes.length > 1) shape = "player";
    else if (athletesNamed === 0 && usesPronoun && PLAYER_WORDS.test(lower) && ctxAthletes.length > 0) shape = "player";
  }

  if (!shape) return null;
  const p = emptyParsed(shape);
  p.stat = stat;
  p.opponent = m.opponents[0] ?? null;
  if (shape === "event") {
    p.event = events;
    p.seasonWord = seasonWord(text);
    p.gender = m.genders.length === 1 ? m.genders[0]! : null;
    p.athletes = [];
    return p;
  }

  if (shape === "roster") p.seasonWord = seasonWord(text);

  // ---- athletes (from the text, then follow-up context for pronouns) ----
  p.athletes = [...m.athletes];
  // a pair question with one resolved athlete and one shared name ("aaron or henry p"): keep the candidates so the answer can resolve or ask
  const pairWithAmbiguousPartner = athletesNamed === 1 && (shape === "judgment" || shape === "compare") && m.ambiguousAthletes.length > 1 && wantsPair;
  p.ambiguousAthletes = athletesNamed === 0 || pairWithAmbiguousPartner ? m.ambiguousAthletes : [];
  if (shape === "player" && p.athletes.length === 0 && p.ambiguousAthletes.length === 0 && ctxAthletes[0]) p.athletes = [ctxAthletes[0]];
  if (!teamPair && (shape === "judgment" || shape === "compare" || shape === "leaders") && p.athletes.length < 2 && (usesPronoun || p.athletes.length === 0)) {
    for (const a of ctxAthletes) {
      if (!p.athletes.some((x) => x.id === a.id) && p.athletes.length < 2) p.athletes.push(a);
    }
  }

  // ---- multi-sport ----
  if (shape === "multi") p.sports = allSportsIn(text);

  // ---- compare two teams ("compare boys soccer vs girls soccer", "boys or girls soccer") ----
  if (shape === "compare" && (teamPair || p.athletes.length < 2)) {
    const pair = teamPair ?? resolveTeamPair(text, index, m);
    if (pair) {
      p.team = pair[0];
      p.team2 = pair[1];
      p.athletes = [];
    }
  }

  // ---- team ----
  if (!p.team && shape !== "player" && shape !== "multi") {
    if (m.teams.length === 1) p.team = m.teams[0]!;
    else if (m.teams.length > 1) p.ambiguousTeams = m.teams;
    else if (m.sport === null) {
      const id = contextTeamId(ctx);
      const t = id ? index.teamById(id) : undefined;
      if (t) p.team = t;
    }
    // a one-athlete stat question needs no team; the answer finds it from the athlete
    if (!p.team && p.athletes.length === 1 && shape === "leaders") p.team = null;
  }
  if (shape === "leaders" && !p.team && p.athletes.length === 0 && p.ambiguousTeams.length === 0) p.needsTeam = true;
  if (NEEDS_TEAM.has(shape) && shape !== "leaders" && !p.team && p.ambiguousTeams.length === 0) p.needsTeam = true;
  if (shape === "last" && !p.team && p.ambiguousTeams.length === 0) p.needsTeam = !p.opponent;

  return p;
}

/** What the classifier is allowed to return. Everything is re-checked against the index. */
export interface ClassifierOutput {
  shape: string;
  team?: string;
  stat?: string;
  athletes?: string[];
  opponent?: string;
}

/** Turns a validated classifier result into the same Parsed the router produces. Unknown shapes, stats or names become null (treated as "none"). */
export function parsedFromClassifier(c: ClassifierOutput, index: NameIndex, ctx: ContextEntry[] = []): Parsed | null {
  const shapes: Shape[] = ["record", "last", "next", "results", "leaders", "compare", "roster", "multi", "player", "judgment"];
  if (!shapes.includes(c.shape as Shape)) return null;
  const shape = c.shape as Shape;
  const p = emptyParsed(shape);

  if (c.team) {
    const m = index.extract(c.team);
    if (m.teams.length === 1) p.team = m.teams[0]!;
    else if (m.teams.length > 1) p.ambiguousTeams = m.teams;
  }
  if (!p.team && p.ambiguousTeams.length === 0) {
    const id = contextTeamId(ctx);
    const t = id ? index.teamById(id) : undefined;
    if (t) p.team = t;
  }
  if (c.stat) p.stat = findStatInText(c.stat);
  if (c.athletes) {
    for (const name of c.athletes.slice(0, 3)) {
      const a = index.extract(name).athletes[0];
      if (a && !p.athletes.some((x) => x.id === a.id)) p.athletes.push(a);
    }
  }
  if (c.opponent) p.opponent = index.extract(c.opponent).opponents[0] ?? null;
  if (shape === "multi") p.sports = allSportsIn(`${c.team ?? ""} ${c.stat ?? ""}`);
  if (NEEDS_TEAM.has(shape) && !p.team && p.ambiguousTeams.length === 0 && !(shape === "leaders" && p.athletes.length > 0)) p.needsTeam = true;
  if (shape === "last" && !p.team && !p.opponent) p.needsTeam = true;
  return p;
}

/** Normalized form of a question, for cache keys. */
export function normalizeQuestion(text: string): string {
  return normalize(text).trim();
}
