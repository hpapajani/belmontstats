import { leaderColumns } from "@/lib/stats/definitions";
import { statShapeBySport } from "@/config/school.config";
import { canAnswer, phrase } from "./chips";
import { normalize, type IndexAthlete, type IndexTeam, type NameIndex } from "./name-index";

export type SuggestKind = "athlete" | "team" | "question";
export interface Suggestion {
  kind: SuggestKind;
  id: string;
  label: string;
}

/** Every word the typed text has must start some word of the candidate. */
export function tokensMatch(typed: string, candidate: string): boolean {
  const want = normalize(typed).trim().split(" ").filter(Boolean);
  if (want.length === 0) return false;
  const words = normalize(candidate).trim().split(" ");
  return want.every((w) => words.some((x) => x.startsWith(w)));
}

/** Questions built only from real teams and athletes, each one a question the router answers with data. */
export function questionCandidates(index: NameIndex): Array<{ text: string; team?: IndexTeam }> {
  const out: Array<{ text: string; team?: IndexTeam }> = [];
  const teams = [...index.data.teams].sort((a, b) => (b.caps?.played ?? 0) - (a.caps?.played ?? 0));
  for (const tm of teams) {
    const tp = phrase(tm.label);
    const low = tp.toLowerCase();
    if (canAnswer.record(tm)) out.push({ text: `${tp} record`, team: tm }, { text: `${tp} results this season`, team: tm });
    const stat = leaderColumns(statShapeBySport[tm.sport])[0];
    if (stat && canAnswer.leaders(tm)) out.push({ text: `Who leads ${low} in ${stat.label.toLowerCase()}?`, team: tm });
    if (canAnswer.next(tm)) out.push({ text: `When is the next ${low} game?`, team: tm });
    if (canAnswer.roster(tm)) out.push({ text: `Who is on the ${low} roster?`, team: tm });
    const sib = index.data.teams.find((x) => x.sport === tm.sport && x.gender === "girls");
    if (tm.gender === "boys" && sib && canAnswer.record(tm) && canAnswer.record(sib)) {
      out.push({ text: `Compare ${low} and ${phrase(sib.label).toLowerCase()}`, team: tm });
    }
  }
  return out;
}

/**
 * Autocomplete from the in-memory index (no query): athletes, teams and common
 * questions. Athletes match on any part of their name, a first name plus a
 * last initial, or the start of either name. Questions match word by word, and
 * when two athletes are named a comparison question is offered.
 */
export function suggestFromIndex(text: string, index: NameIndex, limits = { athlete: 3, team: 2, question: 3 }): Suggestion[] {
  const typed = text.trim();
  if (typed.length < 2) return [];
  const out: Suggestion[] = [];

  const athletes: IndexAthlete[] = index.data.athletes.filter((a) => tokensMatch(typed, a.name));
  for (const a of athletes.slice(0, limits.athlete)) out.push({ kind: "athlete", id: a.id, label: a.name });

  for (const tm of index.data.teams.filter((x) => tokensMatch(typed, x.label)).slice(0, limits.team)) {
    out.push({ kind: "team", id: tm.id, label: `${tm.label} (${tm.seasonLabel})` });
  }

  const questions: string[] = [];
  const named = index.extract(typed).athletes;
  if (named.length >= 2) questions.push(`Compare ${named[0]!.name} and ${named[1]!.name}`);
  for (const q of questionCandidates(index)) {
    if (tokensMatch(typed, q.text)) questions.push(q.text);
  }
  const seen = new Set<string>();
  for (const q of questions) {
    if (seen.has(q)) continue;
    seen.add(q);
    out.push({ kind: "question", id: q, label: q });
    if (seen.size >= limits.question) break;
  }
  return out;
}
