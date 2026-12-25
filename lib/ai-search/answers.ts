import { and, desc, eq, gte, inArray, isNull, lt } from "drizzle-orm";
import { getTableColumns } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { athlete, game, rosterEntry, season, team } from "@/schema";
import { gameStatInvasion } from "@/schema/stats/invasion";
import { gameStatVolleyball } from "@/schema/stats/volleyball";
import { gameStatDiamond } from "@/schema/stats/diamond";
import { gameStatRugby } from "@/schema/stats/rugby";
import { gameStatTrackField } from "@/schema/stats/track-field";
import { schoolYearWindow } from "./events";
import { bestPerAthlete, buildEvent, noEventResults, type EventGroup, type MarkType } from "./event-templates";
import { getTeamSchedule, type TeamScheduleData } from "@/lib/db/public-reads";
import { formatOpponentName, formatSportLabel, formatSportName } from "@/lib/game/labels";
import { computeGrade } from "@/lib/athlete/grade";
import { getAthleteSeasonRollup } from "@/lib/rollup";
import type { Gender, SportName } from "@/config/school.config";
import { statShapeBySport, type StatShape } from "@/config/school.config";
import {
  LEADER_SHAPES,
  athleteCoverageOk,
  leaderColumns,
  statsForShape,
  teamCoverageOk,
  type StatDef,
} from "@/lib/stats/definitions";
import { findMultiSportAthletes } from "./tools";
import type { IndexAthlete, IndexTeam, NameIndex } from "./name-index";
import type { Parsed } from "./router";
import { candidateChips, compareChips, defaultChips, finalizeChips, phrase } from "./chips";
import { buildCompareLog, buildCompareMixed, buildPlayer, type LogEntry, type PlayerSummary, type PlayerTeamInput } from "./player-templates";
import {
  buildCompareAthletes,
  buildCompareTeams,
  buildLast,
  buildLeaders,
  buildMulti,
  buildNext,
  buildRecord,
  buildResults,
  buildRoster,
  fmtShort,
  t,
  type Built,
  type CompareSide,
  type SchedGame,
  type TeamStatRow,
} from "./templates";
import {
  DECLINE_MESSAGE,
  type Answer,
  type ContextEntry,
  type Seg,
  type Widget,
} from "./types";

export const todayIso = (): string => new Date().toISOString().slice(0, 10);

/** Flat stat tables the router can rank: one row per athlete per game. */
const FLAT_TABLES = {
  invasion: gameStatInvasion,
  volleyball: gameStatVolleyball,
  diamond: gameStatDiamond,
  rugby: gameStatRugby,
} as const;
type FlatShape = keyof typeof FLAT_TABLES;

const isFlat = (s: StatShape): s is FlatShape => (LEADER_SHAPES as readonly string[]).includes(s);

export interface TeamStats {
  rows: TeamStatRow[];
  gamesRecorded: number;
  gamesPlayed: number;
}

/** One query: every athlete's per-game stat rows for a team, summed in code. */
export async function loadTeamStats(teamId: string, shape: StatShape, schedule: TeamScheduleData): Promise<TeamStats> {
  const gamesPlayed = schedule.games.filter((g) => g.status !== "scheduled").length;
  if (!isFlat(shape)) return { rows: [], gamesRecorded: 0, gamesPlayed };
  const table = FLAT_TABLES[shape] as typeof gameStatInvasion;
  const fields = statsForShape(shape).filter((d) => d.kind === "count").map((d) => d.key);
  const cols = getTableColumns(table);
  const raw = (await db
    .select({ ...cols, firstName: athlete.firstName, lastName: athlete.lastName })
    .from(table)
    .innerJoin(game, eq(table.gameId, game.id))
    .innerJoin(athlete, eq(table.athleteId, athlete.id))
    .where(and(eq(game.teamId, teamId), isNull(game.deletedAt), eq(athlete.isHidden, false)))) as unknown as Array<Record<string, unknown>>;

  const byAthlete = new Map<string, TeamStatRow>();
  const games = new Set<string>();
  for (const r of raw) {
    const id = String(r.athleteId);
    games.add(String(r.gameId));
    const row = byAthlete.get(id) ?? {
      athleteId: id,
      name: `${String(r.firstName)} ${String(r.lastName)}`,
      gp: 0,
      totals: Object.fromEntries(fields.map((f) => [f, 0])),
    };
    row.gp += 1;
    for (const f of fields) row.totals[f] = (row.totals[f] ?? 0) + Number(r[f] ?? 0);
    byAthlete.set(id, row);
  }
  return { rows: [...byAthlete.values()], gamesRecorded: games.size, gamesPlayed };
}

const toSched = (s: TeamScheduleData): SchedGame[] =>
  s.games.map((g) => ({
    gameId: g.gameId,
    opponent: g.opponent.replace(/\s*\(MA\)$/i, ""),
    date: g.date,
    homeAway: g.homeAway,
    status: g.status,
    teamScore: g.teamScore,
    opponentScore: g.opponentScore,
  }));

export interface Deps {
  index: NameIndex;
  judgmentAvailable: boolean;
  today?: string;
}

function finish(
  built: Built<Widget>,
  opts: {
    parsed: Parsed;
    team?: IndexTeam | null;
    athletes?: IndexAthlete[];
    sportNames?: string[];
    stat?: StatDef | null;
    source: Answer["source"];
    context: ContextEntry | null;
    shareable: boolean;
    question: string;
    deps: Deps;
  },
): Answer {
  const chips = finalizeChips(
    candidateChips(
      {
        shape: opts.parsed.shape,
        team: opts.team ?? null,
        athletes: opts.athletes,
        stat: opts.stat ?? null,
        sportNames: opts.sportNames,
        judgmentAvailable: opts.deps.judgmentAvailable,
      },
      opts.deps.index,
    ),
    opts.deps.index,
    opts.context,
    opts.deps.judgmentAvailable,
  );
  return {
    kind: "router",
    sentence: built.sentence,
    widget: built.widget,
    source: opts.source,
    shareQuery: opts.shareable ? opts.question : null,
    chips,
    context: opts.context,
  };
}

export function declineAnswer(index: NameIndex): Answer {
  return {
    kind: "decline",
    sentence: [t(DECLINE_MESSAGE)],
    widget: null,
    source: null,
    shareQuery: null,
    chips: defaultChips(index).slice(0, 3),
    context: null,
  };
}

/** A question that matched a shape but is missing its team, or fits more than one. */
export function clarifyAnswer(p: Parsed, index: NameIndex): Answer {
  if (p.ambiguousTeams.length > 0) {
    const names = p.ambiguousTeams.map((x) => x.label);
    const suffix: Record<string, (label: string) => string> = {
      record: (l) => `${phrase(l)} record`,
      last: (l) => `How did ${phrase(l).toLowerCase()} do in their last game?`,
      next: (l) => `When is the next ${phrase(l).toLowerCase()} game?`,
      results: (l) => `${phrase(l)} results this season`,
      leaders: (l) => `Who leads ${phrase(l).toLowerCase()}?`,
      roster: (l) => `Who is on the ${phrase(l).toLowerCase()} roster?`,
    };
    const make = suffix[p.shape] ?? ((l: string) => `${phrase(l)} record`);
    return {
      kind: "clarify",
      sentence: [t(`Do you mean ${names.join(" or ")}?`)],
      widget: null,
      source: null,
      shareQuery: null,
      chips: names.map(make).slice(0, 3),
      context: null,
    };
  }
  return {
    kind: "clarify",
    sentence: [t("Which team do you mean? Name a team, like \"Boys soccer record\".")],
    widget: null,
    source: null,
    shareQuery: null,
    chips: defaultChips(index).slice(0, 3),
    context: null,
  };
}

/**
 * The teams an athlete is on: the most recent season's team for each sport and
 * gender. Not limited to the current season, because an athlete's results often
 * sit on the season they actually competed in.
 */
export async function loadAthleteTeams(athleteId: string, index: NameIndex): Promise<IndexTeam[]> {
  const rows = await db
    .select({ teamId: team.id, sport: team.sport, gender: team.gender, seasonLabel: season.label })
    .from(rosterEntry)
    .innerJoin(team, eq(rosterEntry.teamId, team.id))
    .innerJoin(season, eq(team.seasonId, season.id))
    .where(eq(rosterEntry.athleteId, athleteId))
    .orderBy(desc(season.startDate));
  const seen = new Set<string>();
  const out: IndexTeam[] = [];
  for (const r of rows) {
    const key = `${r.sport}:${r.gender}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const sport = r.sport as SportName;
    const gender = r.gender as Gender;
    out.push(
      index.teamById(r.teamId) ?? { id: r.teamId, sport, gender, label: formatSportLabel(sport, gender), seasonLabel: r.seasonLabel },
    );
  }
  return out;
}

/** Picks the team for each athlete so two athletes are compared on the same stat shape when possible. */
export async function pickTeamPair(a: IndexAthlete, c: IndexAthlete, index: NameIndex): Promise<[IndexTeam, IndexTeam] | null> {
  const [ta, tc] = await Promise.all([loadAthleteTeams(a.id, index), loadAthleteTeams(c.id, index)]);
  if (ta.length === 0 || tc.length === 0) return null;
  let best: [IndexTeam, IndexTeam] | null = null;
  let bestScore = -1;
  for (const x of ta) {
    for (const y of tc) {
      const same = statShapeBySport[x.sport] === statShapeBySport[y.sport];
      const score = (same ? 2 : 0) + (x.sport === y.sport ? 1 : 0);
      if (score > bestScore) {
        best = [x, y];
        bestScore = score;
      }
    }
  }
  return best;
}

/** Everything the compare widget and the judgment prompt need about one athlete on one team. */
export interface AthleteSide extends CompareSide {
  teamId: string;
  sport: IndexTeam["sport"];
  shape: StatShape;
  /** Per-game rate for each counting stat. */
  perGame: Record<string, number>;
  teamAvgPerGame: Record<string, number>;
  /** 1 = best on the team by per-game rate. */
  rankOnTeam: Record<string, number>;
  teamSize: number;
}

export async function loadSide(
  a: IndexAthlete,
  teamRow: IndexTeam,
  cache: Map<string, { stats: TeamStats; schedule: TeamScheduleData }>,
): Promise<AthleteSide> {
  const shape = statShapeBySport[teamRow.sport];
  let entry = cache.get(teamRow.id);
  if (!entry) {
    const schedule = await getTeamSchedule(teamRow.id);
    if (!schedule) throw new Error("team not found");
    entry = { schedule, stats: await loadTeamStats(teamRow.id, shape, schedule) };
    cache.set(teamRow.id, entry);
  }
  const { stats } = entry;
  const mine = stats.rows.find((r) => r.athleteId === a.id);
  const counts = statsForShape(shape).filter((d) => d.kind === "count");
  const perGame: Record<string, number> = {};
  const avg: Record<string, number> = {};
  const rank: Record<string, number> = {};
  const gp = mine?.gp ?? 0;
  for (const d of counts) {
    const rates = stats.rows.filter((r) => r.gp > 0).map((r) => ({ id: r.athleteId, v: (r.totals[d.key] ?? 0) / r.gp }));
    avg[d.key] = rates.length ? rates.reduce((s, x) => s + x.v, 0) / rates.length : 0;
    perGame[d.key] = gp > 0 ? (mine!.totals[d.key] ?? 0) / gp : 0;
    rank[d.key] = 1 + rates.filter((x) => x.v > perGame[d.key]!).length;
  }
  return {
    athleteId: a.id,
    name: a.name,
    teamId: teamRow.id,
    teamLabel: teamRow.label,
    sport: teamRow.sport,
    shape,
    gamesPlayed: stats.gamesPlayed,
    gamesRecorded: gp,
    totals: mine?.totals ?? (isFlat(shape) ? Object.fromEntries(counts.map((d) => [d.key, 0])) : null),
    coverageOk: athleteCoverageOk(gp, stats.gamesPlayed),
    perGame,
    teamAvgPerGame: avg,
    rankOnTeam: rank,
    teamSize: stats.rows.length,
  };
}

export async function loadSidePair(a: IndexAthlete, c: IndexAthlete, index: NameIndex) {
  const picked = await pickTeamPair(a, c, index);
  if (!picked) return null;
  const cache = new Map<string, { stats: TeamStats; schedule: TeamScheduleData }>();
  const [x, y] = picked;
  const [sa, sc] = await Promise.all([loadSide(a, x, cache), loadSide(c, y, cache)]);
  return { a: sa, c: sc, sameShape: sa.shape === sc.shape };
}

const isLogShape = (s: StatShape): boolean => !isFlat(s);

/** Season numbers for one side of a mixed comparison. */
function seasonLine(shape: StatShape, summary: PlayerSummary): string {
  if (summary.kind === "totals") {
    const parts = statsForShape(shape)
      .filter((d) => d.kind === "count")
      .slice(0, 2)
      .map((d) => `${summary.totals[d.key] ?? 0} ${d.abbr}`);
    return parts.join(", ");
  }
  if (summary.kind === "record") return `${summary.wins}-${summary.losses}`;
  const events = new Set(summary.entries.map((e) => e.eventName ?? "Race")).size;
  return `${events} ${events === 1 ? "event" : "events"}`;
}

/**
 * Two athletes where at least one plays a time-and-mark sport (track, cross
 * country): compared in code from the season rollup, with no
 * model call. Two log sports get a shared-event comparison; anything else is
 * shown side by side and not ranked.
 */
export async function compareNonFlat(a: IndexAthlete, c: IndexAthlete, x: IndexTeam, y: IndexTeam): Promise<Built<Widget>> {
  const [ra, rc] = await Promise.all([getAthleteSeasonRollup(a.id), getAthleteSeasonRollup(c.id)]);
  const ta = ra?.teams.find((r) => r.teamId === x.id);
  const tc = rc?.teams.find((r) => r.teamId === y.id);
  const sumA = ta?.summary as PlayerSummary | undefined;
  const sumC = tc?.summary as PlayerSummary | undefined;
  if (ta && tc && sumA?.kind === "log" && sumC?.kind === "log") {
    return buildCompareLog(
      { athleteId: a.id, name: a.name, teamLabel: x.label, entries: sumA.entries as LogEntry[], gamesPlayed: ta.gamesPlayed, gamesRecorded: ta.gamesRecorded },
      { athleteId: c.id, name: c.name, teamLabel: y.label, entries: sumC.entries as LogEntry[], gamesPlayed: tc.gamesPlayed, gamesRecorded: tc.gamesRecorded },
    );
  }
  return buildCompareMixed(
    { athleteId: a.id, name: a.name, teamLabel: x.label, gamesPlayed: ta?.gamesPlayed ?? 0, gamesRecorded: ta?.gamesRecorded ?? 0, seasonLine: ta && sumA ? seasonLine(ta.shape, sumA) : "No stats" },
    { athleteId: c.id, name: c.name, teamLabel: y.label, gamesPlayed: tc?.gamesPlayed ?? 0, gamesRecorded: tc?.gamesRecorded ?? 0, seasonLine: tc && sumC ? seasonLine(tc.shape, sumC) : "No stats" },
  );
}

/** True when a comparison between these two teams needs the in-code (non-counting) path. */
export const needsNonFlat = (x: IndexTeam, y: IndexTeam): boolean => isLogShape(statShapeBySport[x.sport]) || isLogShape(statShapeBySport[y.sport]);

const sportSuffix = (a: AthleteSide, c: AthleteSide): string => (a.sport === c.sport ? a.teamLabel : "");

/**
 * Builds the answer for every shape except `judgment` (which the orchestrator
 * handles, because it may call the model). Every number comes from the database.
 */
export async function answerShape(p: Parsed, question: string, deps: Deps): Promise<Answer> {
  const { index } = deps;
  const today = deps.today ?? todayIso();
  const lowerQ = question.toLowerCase();

  if (p.ambiguousTeams.length > 0 || p.needsTeam) return clarifyAnswer(p, index);

  // ---------------------------------------------------------- multi
  if (p.shape === "multi") {
    const keywords = p.sports.map((s) => s.replace(/_/g, " "));
    const results = await findMultiSportAthletes(keywords.length > 0 ? keywords : undefined);
    const names = p.sports.map((s) => formatSportName(s).replace(/^Indoor /, "").toLowerCase());
    const built = buildMulti({ sportNames: names, results });
    const athletes = results.slice(0, 1).map((r) => index.athleteById(r.athleteId)).filter((x): x is IndexAthlete => !!x);
    return finish(built, {
      parsed: p,
      athletes,
      sportNames: results[0]?.sports.slice(0, 2) ?? names,
      source: { label: "Rosters", href: "/teams" },
      context: results.length > 0 ? { shape: "multi", athleteIds: results.slice(0, 5).map((r) => r.athleteId) } : { shape: "multi" },
      shareable: true,
      question,
      deps,
    });
  }

  // ------------------------------------------------------------- event
  if (p.shape === "event") return answerEvent(p, question, deps);

  // ------------------------------------------------------------ player
  if (p.shape === "player") return answerPlayer(p, question, deps);

  // ------------------------------------------------- compare (athletes)
  if (p.shape === "compare" && p.athletes.length === 1 && p.ambiguousAthletes.length > 1) {
    const r = await resolveAmbiguousPartner(p, index);
    if (r && "ask" in r) return r.ask;
    if (r) p = { ...p, athletes: r.athletes, ambiguousAthletes: [] };
  }
  if (p.shape === "compare" && p.athletes.length >= 2) {
    const picked = await pickTeamPair(p.athletes[0]!, p.athletes[1]!, index);
    if (!picked) return clarifyNoRoster(p.athletes[0]!, p.athletes[1]!, index);
    const [tx, ty] = picked;
    const athletes = p.athletes.slice(0, 2);
    if (needsNonFlat(tx, ty)) {
      const built = await compareNonFlat(athletes[0]!, athletes[1]!, tx, ty);
      return finish(built, {
        parsed: p,
        team: tx,
        athletes,
        source: { label: `${tx.label} results`, href: `/team/${tx.id}` },
        context: { shape: "compare", teamId: tx.id, athleteIds: athletes.map((x) => x.id) },
        shareable: true,
        question,
        deps,
      });
    }
    const pair = await loadSidePair(athletes[0]!, athletes[1]!, index);
    if (!pair) return clarifyNoRoster(athletes[0]!, athletes[1]!, index);
    const columns = pair.sameShape ? statsForShape(pair.a.shape).filter((d) => d.kind === "count" || d.kind === "ratio") : [];
    const built = buildCompareAthletes(pair.a, pair.c, columns, pair.sameShape);
    return finish(built, {
      parsed: p,
      team: index.teamById(pair.a.teamId),
      athletes,
      source: { label: `${sportSuffix(pair.a, pair.c) || "Season"} stats`.replace(/^./, (x) => x.toUpperCase()), href: `/team/${pair.a.teamId}` },
      context: { shape: "compare", teamId: pair.a.teamId, athleteIds: athletes.map((x) => x.id) },
      shareable: true,
      question,
      deps,
    });
  }

  // ------------------------------------------------- compare (teams)
  if (p.shape === "compare" && p.team && p.team2) {
    const [sa, sb] = await Promise.all([getTeamSchedule(p.team.id), getTeamSchedule(p.team2.id)]);
    const built = buildCompareTeams(
      { label: p.team.label, games: sa ? toSched(sa) : [] },
      { label: p.team2.label, games: sb ? toSched(sb) : [] },
      { verdict: true },
    );
    return finish(built, {
      parsed: p,
      team: p.team,
      source: { label: `${p.team.label} schedule`, href: `/team/${p.team.id}` },
      context: { shape: "compare", teamId: p.team.id },
      shareable: true,
      question,
      deps,
    });
  }
  if (p.shape === "compare") {
    return clarifyCompare(index);
  }

  // ------------------------- leaders for a single named athlete, no team
  if (p.shape === "leaders" && !p.team && p.athletes.length >= 1) {
    const a = p.athletes[0]!;
    const teams = await loadAthleteTeams(a.id, index);
    const want = p.stat;
    const match = teams.find((x) => !want || statsForShape(statShapeBySport[x.sport]).some((d) => d.key === want.key)) ?? teams[0];
    if (!match) return declineAnswer(index);
    p = { ...p, team: match };
    return leadersAnswer(p, question, deps, a.id);
  }

  // opponent-only "last result" (no team): the most recent game against them across current teams
  if (p.shape === "last" && !p.team && p.opponent) {
    let found: { team: IndexTeam; sched: TeamScheduleData; game: SchedGame } | null = null;
    for (const tm of index.data.teams) {
      const s = await getTeamSchedule(tm.id);
      if (!s) continue;
      const g = toSched(s).filter((x) => x.opponent.toLowerCase() === p.opponent!.name.toLowerCase() && x.teamScore !== null).sort((x, y) => (x.date < y.date ? 1 : -1))[0];
      if (g && (!found || g.date > found.game.date)) found = { team: tm, sched: s, game: g };
    }
    if (!found) {
      return {
        kind: "router",
        sentence: [t(`I couldn't find a recorded game against ${p.opponent.name} this season.`)],
        widget: null,
        source: null,
        shareQuery: question,
        chips: defaultChips(index).slice(0, 3),
        context: null,
      };
    }
    p = { ...p, team: found.team };
  }

  const tm = p.team!;
  if (p.shape === "roster" && p.seasonWord === "last") return answerPastRoster(p, tm, question, deps);
  const schedule = await getTeamSchedule(tm.id);
  if (!schedule) return declineAnswer(index);
  const games = toSched(schedule);
  const teamHref = `/team/${tm.id}`;
  const base = { parsed: p, team: tm, question, deps, shareable: true };

  switch (p.shape) {
    case "record": {
      const built = buildRecord({ label: tm.label, teamHref, games });
      return finish(built, { ...base, source: { label: `${tm.label} schedule`, href: teamHref }, context: { shape: "record", teamId: tm.id } });
    }
    case "last": {
      const askedWin = /\b(beat|win|won|defeat)\b/.test(lowerQ);
      const built = buildLast({ label: tm.label, opponent: p.opponent?.name ?? null, games, askedWin, todayIso: today });
      const shown = built.widget && "href" in built.widget ? built.widget.href : teamHref;
      return finish(built, {
        ...base,
        source: { label: built.widget ? "Box score" : `${tm.label} schedule`, href: shown },
        context: { shape: "last", teamId: tm.id, gameId: shown.startsWith("/box-score/") ? shown.slice(11) : undefined },
      });
    }
    case "next": {
      const built = buildNext({ label: tm.label, teamHref, games, todayIso: today });
      return finish(built, { ...base, source: { label: `${tm.label} schedule`, href: teamHref }, context: { shape: "next", teamId: tm.id } });
    }
    case "results": {
      const built = buildResults({ label: tm.label, teamHref, games });
      return finish(built, { ...base, source: { label: `${tm.label} schedule`, href: teamHref }, context: { shape: "results", teamId: tm.id } });
    }
    case "roster": {
      const built = buildRoster({ label: tm.label, seasonLabel: tm.seasonLabel, roster: schedule.roster });
      return finish(built, { ...base, source: { label: `${tm.label} roster`, href: teamHref }, context: { shape: "roster", teamId: tm.id } });
    }
    case "leaders":
      return leadersAnswer(p, question, deps);
    default:
      return declineAnswer(index);
  }
}

/** "Who was on the roster last year?": one query for the same sport and gender in the previous school year. No model call. */
async function answerPastRoster(p: Parsed, tm: IndexTeam, question: string, deps: Deps): Promise<Answer> {
  const window = schoolYearWindow(new Date(), 1);
  const rows = await db
    .select({
      id: athlete.id,
      firstName: athlete.firstName,
      lastName: athlete.lastName,
      jerseyNumber: rosterEntry.jerseyNumber,
      seasonLabel: season.label,
    })
    .from(team)
    .innerJoin(season, eq(team.seasonId, season.id))
    .innerJoin(rosterEntry, eq(rosterEntry.teamId, team.id))
    .innerJoin(athlete, eq(rosterEntry.athleteId, athlete.id))
    .where(and(eq(team.sport, tm.sport), eq(team.gender, tm.gender), gte(season.startDate, window.from), lt(season.startDate, window.to), eq(athlete.isHidden, false)));
  const built = buildRoster({ label: tm.label, seasonLabel: rows[0]?.seasonLabel ?? window.label, roster: rows });
  return finish(built, {
    parsed: p,
    team: tm,
    question,
    deps,
    shareable: true,
    source: { label: `${tm.label} roster`, href: `/team/${tm.id}` },
    context: { shape: "roster", teamId: tm.id },
  });
}

function clarifyCompare(index: NameIndex): Answer {
  return {
    kind: "clarify",
    sentence: [t("Who do you want to compare?")],
    widget: null,
    source: null,
    shareQuery: null,
    chips: finalizeChips([...compareChips(index), ...defaultChips(index)], index, null, true),
    context: null,
  };
}

/**
 * One athlete named plus a shared name ("aaron or henry p"): pick the candidate who
 * shares a sport with the named athlete. Returns the pair when that is unique, otherwise
 * a question listing the candidates by full name.
 */
export async function resolveAmbiguousPartner(p: Parsed, index: NameIndex): Promise<{ athletes: IndexAthlete[] } | { ask: Answer } | null> {
  if (p.athletes.length !== 1 || p.ambiguousAthletes.length < 2) return null;
  const known = p.athletes[0]!;
  const [knownTeams, ...candTeams] = await Promise.all([known, ...p.ambiguousAthletes].map((x) => loadAthleteTeams(x.id, index)));
  const sports = new Set(knownTeams!.map((x) => x.sport));
  const sameSport = p.ambiguousAthletes.filter((_, i) => candTeams[i]!.some((x) => sports.has(x.sport)));
  if (sameSport.length === 1) return { athletes: [known, sameSport[0]!] };
  const options = sameSport.length > 1 ? sameSport : p.ambiguousAthletes;
  const label = (a: IndexAthlete) => {
    const ts = candTeams[p.ambiguousAthletes.indexOf(a)]!;
    return ts.length ? `${a.name} (${ts.map((x) => x.label).join(", ")})` : a.name;
  };
  return {
    ask: {
      kind: "clarify",
      sentence: [t(`Which one do you mean: ${options.map(label).join(" or ")}?`)],
      widget: null,
      source: null,
      shareQuery: null,
      chips: options.slice(0, 3).map((a) => `Who is better, ${a.name} or ${known.name}?`),
      context: null,
    },
  };
}

/** Two named athletes, at least one of whom is on no roster at all. */
function clarifyNoRoster(a: IndexAthlete, c: IndexAthlete, index: NameIndex): Answer {
  return {
    ...declineAnswer(index),
    kind: "clarify",
    sentence: [t(`${a.name} and ${c.name} both need to be on a team roster before they can be compared.`)],
  };
}

/** The recent game lines for a counting sport: what the athlete did in each of their last games. */
async function recentGameLines(athleteId: string, teamId: string, shape: StatShape): Promise<PlayerTeamInput["recent"]> {
  if (!isFlat(shape)) return [];
  const table = FLAT_TABLES[shape] as typeof gameStatInvasion;
  const defs = statsForShape(shape).filter((d) => d.kind === "count");
  const cols = getTableColumns(table);
  const rows = (await db
    .select({ ...cols, date: game.date, opponent: game.opponent, homeAway: game.homeAway })
    .from(table)
    .innerJoin(game, eq(table.gameId, game.id))
    .where(and(eq(table.athleteId, athleteId), eq(game.teamId, teamId), isNull(game.deletedAt)))
    .orderBy(desc(game.date))
    .limit(5)) as unknown as Array<Record<string, unknown>>;
  return rows.map((r) => {
    const parts = defs.filter((d) => Number(r[d.key] ?? 0) > 0).map((d) => `${r[d.key]} ${d.abbr}`);
    return {
      label: `${fmtShort(String(r.date))} ${r.homeAway === "away" ? "at" : "vs"} ${formatOpponentName(String(r.opponent))}`,
      value: parts.length > 0 ? parts.join(", ") : "No stats",
      href: `/box-score/${String(r.gameId)}`,
    };
  });
}

/** The typed name, cleaned up for display ("Arda Akay"), or null when the text is too long to be a name. */
function typedName(question: string): string | null {
  const cleaned = question.replace(/[?!.]+$/g, "").trim();
  return cleaned.length > 0 && cleaned.split(/\s+/).length <= 4 ? cleaned : null;
}

/** A name that matches nobody on any roster: say so plainly instead of asking who is meant. */
export function playerNotFoundAnswer(question: string): Answer {
  const name = typedName(question);
  return {
    kind: "decline",
    sentence: [t(name ? `I couldn't find a player named ${name} on any Belmont roster.` : "I couldn't find that player on any Belmont roster.")],
    widget: null,
    source: null,
    shareQuery: null,
    chips: [],
    context: null,
  };
}

/** True when the whole question reads like a person's name (two or three capitalised words, no sport words). */
export function looksLikePersonName(question: string, index: NameIndex): boolean {
  const q = question.replace(/[?!.]+$/g, "").trim();
  if (!/^[\p{Lu}][\p{L}'’-]*(\s+[\p{Lu}][\p{L}'’-]*){1,2}$/u.test(q)) return false;
  const m = index.extract(q);
  return !m.sport && !m.gender && m.teams.length === 0 && m.opponents.length === 0;
}

/** A player's name on its own: season numbers, best marks or recent games, one widget. */
async function answerPlayer(p: Parsed, question: string, deps: Deps): Promise<Answer> {
  const { index } = deps;
  const a = p.athletes[0];
  if (!a) {
    const names = p.ambiguousAthletes.map((x) => x.name);
    if (names.length === 0) return playerNotFoundAnswer(question);
    return {
      kind: "clarify",
      sentence: [t(`Which player do you mean? ${names.join(", ")}.`)],
      widget: null,
      source: null,
      shareQuery: null,
      chips: [],
      context: null,
    };
  }
  const [row] = await db.select().from(athlete).where(eq(athlete.id, a.id)).limit(1);
  const [rollup, teams, rosterRows] = await Promise.all([
    getAthleteSeasonRollup(a.id),
    loadAthleteTeams(a.id, index),
    db.select({ teamId: rosterEntry.teamId, jersey: rosterEntry.jerseyNumber }).from(rosterEntry).where(eq(rosterEntry.athleteId, a.id)),
  ]);
  const jerseys = new Map(rosterRows.map((r) => [r.teamId, r.jersey]));
  const inputs: PlayerTeamInput[] = [];
  for (const tm of teams.slice(0, 3)) {
    const rt = rollup?.teams.find((r) => r.teamId === tm.id);
    if (!rt) continue;
    inputs.push({
      label: tm.label,
      href: `/team/${tm.id}`,
      jersey: jerseys.get(tm.id) ?? null,
      seasonLabel: tm.seasonLabel,
      shape: rt.shape,
      gamesPlayed: rt.gamesPlayed,
      gamesRecorded: rt.gamesRecorded,
      summary: rt.summary as PlayerSummary,
      recent: await recentGameLines(a.id, tm.id, rt.shape),
    });
  }
  inputs.sort((x, y) => y.gamesRecorded - x.gamesRecorded);
  const grade = row ? computeGrade(row.classYear, new Date()) : null;
  const classLabel =
    grade?.kind === "grade" ? `Grade ${grade.value}` : grade?.kind === "alumni" ? `Class of ${row?.classYear}` : row?.grade ? `Grade ${row.grade}` : null;
  const built = buildPlayer({ name: a.name, href: `/athlete/${a.id}`, classLabel, teams: inputs });
  const primary = inputs[0] ? teams.find((x) => x.label === inputs[0]!.label) : teams[0];
  const current = primary ? index.data.teams.find((x) => x.sport === primary.sport && x.gender === primary.gender) ?? primary : null;
  return finish(built, {
    parsed: p,
    team: current,
    athletes: [a],
    source: { label: "Athlete page", href: `/athlete/${a.id}` },
    context: { shape: "player", athleteIds: [a.id], teamId: primary?.id },
    shareable: true,
    question,
    deps,
  });
}

async function leadersAnswer(p: Parsed, question: string, deps: Deps, focusAthleteId?: string): Promise<Answer> {
  const { index } = deps;
  const tm = p.team!;
  const shape = statShapeBySport[tm.sport];
  const teamHref = `/team/${tm.id}`;
  const schedule = await getTeamSchedule(tm.id);
  if (!schedule) return declineAnswer(index);

  if (!isFlat(shape)) {
    return {
      kind: "router",
      sentence: [t(`Stat leaders aren't tracked for ${tm.label}. Results and schedules are available.`)],
      widget: null,
      source: { label: `${tm.label} schedule`, href: teamHref },
      shareQuery: question,
      chips: finalizeChips([`${phrase(tm.label)} record`, `${phrase(tm.label)} results this season`, `When is the next ${phrase(tm.label).toLowerCase()} game?`], index, null, deps.judgmentAvailable),
      context: { shape: "leaders", teamId: tm.id },
    };
  }

  const stats = await loadTeamStats(tm.id, shape, schedule);
  const columns = leaderColumns(shape);
  const known = statsForShape(shape);
  const stat = p.stat && known.some((d) => d.key === p.stat!.key) ? p.stat : columns[0]!;
  const allColumns = columns.some((c) => c.key === stat.key) ? columns : [...columns, stat];
  const built = buildLeaders({
    label: tm.label,
    teamHref,
    columns: allColumns,
    stat,
    rows: stats.rows,
    teamGamesPlayed: stats.gamesPlayed,
    teamGamesRecorded: stats.gamesRecorded,
    teamCoverageOk: teamCoverageOk(stats.gamesRecorded, stats.gamesPlayed),
    focusAthleteId,
  });
  let widget: Widget | null = built.widget;
  const sentence: Seg[] = built.sentence;
  if (!widget && stats.gamesPlayed > 0) {
    // sparse stats: still show the result widget so the visitor gets something real (AI-SEARCH-PLAN.md section 4)
    const rec = buildRecord({ label: tm.label, teamHref, games: toSched(schedule) });
    widget = rec.widget ? { ...rec.widget, teamHref: null } : null;
  }
  const top = built.widget && built.widget.kind === "leaders" ? built.widget.rows.slice(0, 2).map((r) => r.athleteId) : [];
  const athletes = top.map((id) => index.athleteById(id)).filter((x): x is IndexAthlete => !!x);
  return finish(
    { sentence, widget },
    {
      parsed: p,
      team: tm,
      athletes,
      stat,
      source: { label: `${tm.label} season stats`, href: teamHref },
      context: { shape: "leaders", teamId: tm.id, athleteIds: top },
      shareable: true,
      question,
      deps,
    },
  );
}


interface EventRow {
  athleteId: string;
  name: string;
  value: number;
  type: MarkType;
  place: number | null;
  gameId: string;
  date: string;
  gender: Gender;
  sport: SportName;
  teamId: string;
  eventName: string;
  seasonLabel: string;
  seasonStart: string;
}

/** Every recorded result for these event names, optionally inside a date window and for one gender. */
async function loadEventRows(names: string[], window: { from: string; to: string } | null, gender: Gender | null): Promise<EventRow[]> {
  const extra = [
    isNull(game.deletedAt),
    ...(window ? [gte(season.startDate, window.from), lt(season.startDate, window.to)] : []),
    ...(gender ? [eq(team.gender, gender)] : []),
  ];
  const common = {
    athleteId: athlete.id,
    first: athlete.firstName,
    last: athlete.lastName,
    gameId: game.id,
    date: game.date,
    gender: team.gender,
    sport: team.sport,
    teamId: team.id,
    seasonLabel: season.label,
    seasonStart: season.startDate,
  };
  // Swim & dive removed 2026-12-12 (legal audit T2.10): only track events remain.
  const track = await db
      .select({ ...common, eventName: gameStatTrackField.eventName, value: gameStatTrackField.resultValue, rtype: gameStatTrackField.resultType, place: gameStatTrackField.place })
      .from(gameStatTrackField)
      .innerJoin(game, eq(gameStatTrackField.gameId, game.id))
      .innerJoin(team, eq(game.teamId, team.id))
      .innerJoin(season, eq(team.seasonId, season.id))
      .innerJoin(athlete, eq(gameStatTrackField.athleteId, athlete.id))
      .where(and(inArray(gameStatTrackField.eventName, names), eq(athlete.isHidden, false), ...extra));
  const shape = (r: (typeof track)[number], type: MarkType): EventRow => ({
    athleteId: r.athleteId,
    name: `${r.first} ${r.last}`,
    value: Number(r.value),
    type,
    place: r.place,
    gameId: r.gameId,
    date: r.date,
    gender: r.gender as Gender,
    sport: r.sport as SportName,
    teamId: r.teamId,
    eventName: r.eventName,
    seasonLabel: r.seasonLabel,
    seasonStart: r.seasonStart,
  });
  return [
    ...track.map((r) => shape(r, r.rtype === "time" ? "time" : "distance")),
  ];
}

/**
 * "Who had the fastest 55m dash last year?": the best result per athlete in an
 * event for a season, from the recorded results, boys and girls kept apart.
 * "Last year" is the previous school year (August to July).
 */
async function answerEvent(p: Parsed, question: string, deps: Deps): Promise<Answer> {
  const { index } = deps;
  const now = new Date();
  const names = p.event;
  const eventName = names[0]!;
  const window = p.seasonWord === "last" ? schoolYearWindow(now, 1) : p.seasonWord === "this" ? schoolYearWindow(now, 0) : null;
  const asked = p.seasonWord === "last" ? `last year (${window!.label})` : p.seasonWord === "this" ? `this year (${window!.label})` : "any season";

  let rows = await loadEventRows(names, window, p.gender);
  if (!window && rows.length > 0) {
    // no season named: the most recent season that has the event
    const latest = rows.reduce((m, r) => (r.seasonStart > m ? r.seasonStart : m), "");
    rows = rows.filter((r) => r.seasonStart === latest);
  }
  if (rows.length === 0) {
    const any = window ? await loadEventRows(names, null, p.gender) : [];
    const seasons = [...new Set(any.sort((a, b) => (a.seasonStart < b.seasonStart ? 1 : -1)).map((r) => r.seasonLabel))];
    return {
      kind: "router",
      sentence: noEventResults({ eventName, asked, otherSeasons: seasons }),
      widget: null,
      source: null,
      shareQuery: question,
      chips: finalizeChips(defaultChips(index), index, null, deps.judgmentAvailable),
      context: { shape: "event" },
    };
  }

  // one event name, one mark type: the first row decides
  const type = rows[0]!.type;
  const sameEvent = rows.filter((r) => r.eventName === eventName && r.type === type);
  const use = sameEvent.length > 0 ? sameEvent : rows.filter((r) => r.type === type);
  const seasonLabel = [...new Set(use.map((r) => r.seasonLabel))].join(" and ");
  const byGroup = new Map<string, EventRow[]>();
  for (const r of use) {
    const key = `${r.gender}:${r.sport}`;
    byGroup.set(key, [...(byGroup.get(key) ?? []), r]);
  }
  const groups: EventGroup[] = [...byGroup.values()]
    .map((list) => {
      const first = list[0]!;
      return {
        label: formatSportLabel(first.sport, first.gender),
        teamId: first.teamId,
        seasonLabel: [...new Set(list.map((r) => r.seasonLabel))].join(" and "),
        rows: bestPerAthlete(list, type).map((r) => ({ athleteId: r.athleteId, name: r.name, value: r.value, place: r.place, gameId: r.gameId, date: r.date })),
      };
    })
    .sort((a, b) => a.label.localeCompare(b.label));
  const built = buildEvent({
    eventName,
    type,
    seasonLabel,
    groups,
    meets: new Set(use.map((r) => r.gameId)).size,
    athletes: new Set(use.map((r) => r.athleteId)).size,
  });
  const top = groups[0]!;
  const lead = index.data.teams.find((x) => x.id === top.teamId) ?? null;
  const athleteIds = groups.flatMap((g) => g.rows.slice(0, 2).map((r) => r.athleteId)).slice(0, 5);
  return finish(built, {
    parsed: p,
    team: lead,
    source: { label: `${top.label} results`, href: `/team/${top.teamId}` },
    context: { shape: "event", teamId: top.teamId, athleteIds },
    shareable: true,
    question,
    deps,
  });
}
