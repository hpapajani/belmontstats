import type { StatDef } from "@/lib/stats/definitions";
import { LEADER_SHAPES, leaderColumns, teamCoverageOk } from "@/lib/stats/definitions";
import { statShapeBySport } from "@/config/school.config";
import type { IndexAthlete, IndexTeam, NameIndex } from "./name-index";
import { routeQuestion } from "./router";
import type { ContextEntry, Shape } from "./types";

/** "Boys Soccer" -> "Boys soccer" so a chip reads like something a person would type. */
export function phrase(label: string): string {
  return label.charAt(0) + label.slice(1).toLowerCase();
}

export interface ChipInput {
  shape: Shape | "decline" | "clarify";
  team?: IndexTeam | null;
  athletes?: IndexAthlete[];
  stat?: StatDef | null;
  sportNames?: string[];
  judgmentAvailable: boolean;
}

/**
 * What a team can really answer today. Unknown capabilities (undefined caps)
 * count as "yes" so hand-built indexes in tests keep working; the live index
 * always fills them in.
 */
export const canAnswer = {
  record: (t: IndexTeam) => !t.caps || t.caps.played > 0,
  results: (t: IndexTeam) => !t.caps || t.caps.played > 0,
  last: (t: IndexTeam) => !t.caps || t.caps.played > 0,
  next: (t: IndexTeam) => !t.caps || t.caps.upcoming > 0,
  roster: (t: IndexTeam) => !t.caps || t.caps.rosterCount > 0,
  leaders: (t: IndexTeam) =>
    (LEADER_SHAPES as readonly string[]).includes(statShapeBySport[t.sport]) &&
    (!t.caps || teamCoverageOk(t.caps.statGames, t.caps.played)),
};

/** The other gender's team in the same sport, when it has results to compare. */
function sibling(team: IndexTeam, index: NameIndex): IndexTeam | null {
  return index.data.teams.find((x) => x.sport === team.sport && x.gender !== team.gender && canAnswer.record(x)) ?? null;
}

/**
 * Follow-up chips from a fixed map of shape to next shapes, filled with the
 * entities in the current answer (AI-SEARCH-PLAN.md section 3). Each chip must
 * be a question the router can answer AND that will really return something,
 * so a chip never leads to an empty answer or falls through to Gemini.
 */
export function candidateChips(i: ChipInput, index: NameIndex): string[] {
  // the router always answers for the current season's team, so judge the chip by that team's data
  const team = i.team ? (index.data.teams.find((x) => x.sport === i.team!.sport && x.gender === i.team!.gender) ?? i.team) : null;
  const tp = team ? phrase(team.label) : null;
  const primary = team ? leaderColumns(statShapeBySport[team.sport])[0] : undefined;
  const leaders = team && tp && primary && canAnswer.leaders(team) ? `Who leads ${tp.toLowerCase()} in ${primary.label.toLowerCase()}?` : null;
  const record = team && tp && canAnswer.record(team) ? `${tp} record` : null;
  const results = team && tp && canAnswer.results(team) ? `${tp} results this season` : null;
  const next = team && tp && canAnswer.next(team) ? `When is the next ${tp.toLowerCase()} game?` : null;
  const roster = team && tp && canAnswer.roster(team) ? `Who is on the ${tp.toLowerCase()} roster?` : null;
  const sib = team ? sibling(team, index) : null;
  const teamCompare = team && sib && record ? `Compare ${tp!.toLowerCase()} and ${phrase(sib.label).toLowerCase()}` : null;
  const [a, c] = i.athletes ?? [];
  const compare = a && c ? `Compare ${a.name} and ${c.name}` : null;
  const better = i.judgmentAvailable && a && c ? `Who's better, ${a.name} or ${c.name}?` : null;

  let list: Array<string | null> = [];
  switch (i.shape) {
    case "record":
      list = [leaders, results, next, teamCompare];
      break;
    case "last":
      list = [record, leaders, results];
      break;
    case "next":
      list = [record, results, roster];
      break;
    case "results":
      list = [record, leaders, next];
      break;
    case "leaders":
      list = [compare, record, results, leaders];
      break;
    case "roster":
      list = [leaders, record, next];
      break;
    case "compare":
      list = [better, leaders, record, results];
      break;
    case "player":
    case "event":
      list = [record, leaders, next, results];
      break;
    case "judgment":
      list = [compare, leaders, record];
      break;
    case "multi":
      list = [
        i.judgmentAvailable && a && i.sportNames && i.sportNames.length >= 2 ? `Is ${a.name} better at ${i.sportNames[0]!.toLowerCase()} or ${i.sportNames[1]!.toLowerCase()}?` : null,
      ];
      break;
    default:
      break;
  }
  const defaults = defaultChips(index);
  return [...list, ...defaults].filter((x): x is string => x !== null);
}

/**
 * Router-only suggestions for the start screen, declines and clarifications.
 * Built from the teams that really have results, an upcoming game or stats, so
 * every one of them returns a real answer. Different teams are used where the
 * data allows, so the three chips are not all about one team.
 */
export function defaultChips(index: NameIndex): string[] {
  const teams = index.data.teams;
  const used = new Set<string>();
  const take = (ok: (t: IndexTeam) => boolean, rank: (t: IndexTeam) => number): IndexTeam | undefined => {
    const t = teams
      .filter((x) => ok(x) && !used.has(x.id))
      .sort((x, y) => rank(y) - rank(x))[0];
    if (t) used.add(t.id);
    return t;
  };
  const out: string[] = [];
  const lead = take(canAnswer.leaders, (t) => t.caps?.statGames ?? 0);
  if (lead) {
    const primary = leaderColumns(statShapeBySport[lead.sport])[0];
    if (primary) out.push(`Who leads ${phrase(lead.label).toLowerCase()} in ${primary.label.toLowerCase()}?`);
  }
  const rec = take(canAnswer.record, (t) => t.caps?.played ?? 0);
  if (rec) out.push(`${phrase(rec.label)} record`);
  const nxt = take(canAnswer.next, (t) => t.caps?.upcoming ?? 0) ?? teams.find((t) => canAnswer.next(t));
  if (nxt) out.push(`When is the next ${phrase(nxt.label).toLowerCase()} game?`);
  if (out.length === 0 && teams[0]) out.push(`${phrase(teams[0].label)} record`);
  // record first reads best on the start screen
  return out.sort((a, b) => Number(/ record$/.test(b)) - Number(/ record$/.test(a)));
}

/** Keeps up to 3 chips the router can answer; drops judgment chips when judgment is unavailable. */
export function finalizeChips(chips: string[], index: NameIndex, ctx: ContextEntry | null, judgmentAvailable: boolean): string[] {
  const out: string[] = [];
  for (const chip of chips) {
    if (out.includes(chip)) continue;
    const parsed = routeQuestion(chip, index, ctx ? [ctx] : []);
    if (!parsed) continue;
    if (parsed.shape === "judgment" && !judgmentAvailable) continue;
    if (parsed.needsTeam || parsed.ambiguousTeams.length > 0) continue;
    out.push(chip);
    if (out.length === 3) break;
  }
  return out;
}

/** Drops judgment-shaped chips while judgment answers are unavailable (cached answers can carry older chips). */
export function filterChips(chips: string[], index: NameIndex, judgmentAvailable: boolean): string[] {
  if (judgmentAvailable) return chips;
  return chips.filter((c) => routeQuestion(c, index, [])?.shape !== "judgment");
}

/** Suggestions for "who do you want to compare?": a boys and girls pair of one sport that both have results. */
export function compareChips(index: NameIndex): string[] {
  for (const tm of index.data.teams) {
    if (tm.gender !== "boys" || !canAnswer.record(tm)) continue;
    const sib = sibling(tm, index);
    if (sib) return [`Compare ${phrase(tm.label).toLowerCase()} and ${phrase(sib.label).toLowerCase()}`];
  }
  return [];
}
