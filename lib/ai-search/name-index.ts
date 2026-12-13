import { and, inArray, isNull, sql } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { athlete, game, rosterEntry, season, team } from "@/schema";
import { gameStatInvasion } from "@/schema/stats/invasion";
import { gameStatVolleyball } from "@/schema/stats/volleyball";
import { gameStatDiamond } from "@/schema/stats/diamond";
import { gameStatRugby } from "@/schema/stats/rugby";
import { gameStatTrackField } from "@/schema/stats/track-field";
import { eq } from "drizzle-orm";
import { getCurrentTeamIds } from "@/lib/db/current-teams";
import { formatOpponentName, formatSportLabel, getActiveSeasonForDate } from "@/lib/game/labels";
import type { Gender, SportName } from "@/config/school.config";

/**
 * In-memory name index (AI-SEARCH-PLAN.md section 9b.2). A few hundred rows:
 * athletes, the current team per sport/gender, and opponent names. Resolves
 * entities from question text with no database query.
 */
/** What a team can actually answer today, so suggestions never point at an empty answer. */
export interface TeamCaps {
  /** Games with a recorded score. */
  played: number;
  /** Games still to come. */
  upcoming: number;
  /** Games with per-athlete stats recorded (flat-stat sports only). */
  statGames: number;
  rosterCount: number;
}
export interface IndexTeam {
  id: string;
  sport: SportName;
  gender: Gender;
  label: string;
  seasonLabel: string;
  /** Undefined when unknown (tests); treated as "can answer". */
  caps?: TeamCaps;
}
export interface IndexAthlete {
  id: string;
  first: string;
  last: string;
  name: string;
}
export interface IndexOpponent {
  /** Display name, state suffix removed. */
  name: string;
}

export interface IndexData {
  teams: IndexTeam[];
  athletes: IndexAthlete[];
  opponents: IndexOpponent[];
  /** Real event names with recorded results ("55 Meter Dash", "Shot Put"). */
  events?: string[];
}

export interface Mentions {
  /** Sport/gender words found in the text, even if no team matched. */
  sport: SportName | null;
  gender: Gender | null;
  /** Every gender word found ("boys or girls soccer" has both). */
  genders: Gender[];
  /** A first or last name shared by several athletes, named without enough to tell them apart. */
  ambiguousAthletes: IndexAthlete[];
  /** Current teams matching the sport (and gender, if given). More than one means the question is ambiguous. */
  teams: IndexTeam[];
  athletes: IndexAthlete[];
  opponents: IndexOpponent[];
  /** "we", "us", "our", "Belmont". */
  self: boolean;
}

const SPORT_PHRASES: ReadonlyArray<[SportName, string[]]> = [
  ["field_hockey", ["field hockey"]],
  ["ice_hockey", ["ice hockey", "hockey"]],
  ["cross_country", ["cross country", "xc"]],
  ["outdoor_track", ["outdoor track", "track and field", "track field"]],
  ["track", ["indoor track", "track"]],
  ["soccer", ["soccer"]],
  ["lacrosse", ["lacrosse", "lax"]],
  ["volleyball", ["volleyball"]],
  ["baseball", ["baseball"]],
  ["softball", ["softball"]],
  ["tennis", ["tennis"]],
  ["rugby", ["rugby"]],
  ["basketball", ["basketball", "hoops"]],
];

const GENDER_WORDS: ReadonlyArray<[Gender, string[]]> = [
  ["boys", ["boys", "boy", "mens", "men", "male"]],
  ["girls", ["girls", "girl", "womens", "women", "female"]],
];

/** Lowercase, drop apostrophes, replace other punctuation with spaces, pad with single spaces on both ends. */
export function normalize(text: string): string {
  const s = text
    .toLowerCase()
    .replace(/['’]/g, "")
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
  return ` ${s} `;
}

function takePhrase(haystack: string, phrase: string): string | null {
  const needle = ` ${phrase} `;
  const i = haystack.indexOf(needle);
  if (i === -1) return null;
  return haystack.slice(0, i) + " " + haystack.slice(i + needle.length - 1);
}

/** Words that are also first names but almost always mean the word. */
const COMMON_WORDS = new Set<string>(["will", "mark", "wins", "best", "game", "team", "plays", "rank", "most", "this", "that", "what", "when", "who", "does", "doing", "with", "from", "their", "season", "points"]);

/** True when `a` and `b` differ by at most one inserted, deleted or changed letter. */
export function withinOneEdit(a: string, b: string): boolean {
  if (a === b) return true;
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  if (a.length === b.length) return a.slice(i + 1) === b.slice(i + 1);
  return a.length > b.length ? a.slice(i + 1) === b.slice(i) : a.slice(i) === b.slice(i + 1);
}

const RESERVED = new Set<string>([
  "belmont", "team", "game", "games", "season", "goals", "leads", "most", "record", "next", "last", "beat", "win", "lost", "best",
  ...SPORT_PHRASES.flatMap(([, p]) => p.flatMap((x) => x.split(" "))),
]);

export interface NameIndex {
  data: IndexData;
  extract(text: string, opts?: { allowLastName?: boolean }): Mentions;
  teamById(id: string): IndexTeam | undefined;
  athleteById(id: string): IndexAthlete | undefined;
  /** Maximum matches for the header-style lookup. */
  suggest(text: string, limit?: number): Array<{ kind: "athlete" | "team"; id: string; label: string }>;
}

export function buildIndex(data: IndexData, now: Date = new Date()): NameIndex {
  const teamsById = new Map(data.teams.map((t) => [t.id, t]));
  const athletesById = new Map(data.athletes.map((a) => [a.id, a]));
  const lastCounts = new Map<string, number>();
  const firstCounts = new Map<string, number>();
  for (const a of data.athletes) {
    const k = normalize(a.last).trim();
    lastCounts.set(k, (lastCounts.get(k) ?? 0) + 1);
    const f = normalize(a.first).trim();
    firstCounts.set(f, (firstCounts.get(f) ?? 0) + 1);
  }
  const oppNorms = data.opponents
    .map((o) => ({ o, n: normalize(o.name).trim() }))
    .filter((x) => x.n.length > 0)
    .sort((a, b) => b.n.length - a.n.length);
  const oppFirstCounts = new Map<string, number>();
  for (const { n } of oppNorms) {
    const f = n.split(" ")[0]!;
    oppFirstCounts.set(f, (oppFirstCounts.get(f) ?? 0) + 1);
  }

  function extract(text: string, opts?: { allowLastName?: boolean }): Mentions {
    let rest = normalize(text);
    const self = / (we|us|our|belmont|marauders) /.test(rest);

    // 1. sport words (longest phrase first), then gender words
    let sport: SportName | null = null;
    outer: for (const [s, phrases] of SPORT_PHRASES) {
      for (const p of [...phrases].sort((a, b) => b.length - a.length)) {
        const next = takePhrase(rest, p);
        if (next !== null) {
          sport = s;
          rest = next;
          break outer;
        }
      }
    }
    const genders: Gender[] = [];
    for (const [g, words] of GENDER_WORDS) {
      for (const w of words) {
        const next = takePhrase(rest, w);
        if (next !== null) {
          if (!genders.includes(g)) genders.push(g);
          rest = next;
        }
      }
    }
    const gender: Gender | null = genders.length === 1 ? genders[0]! : null;

    // 2. teams for that sport/gender
    let teams: IndexTeam[] = [];
    if (sport) {
      const wanted: SportName[] =
        sport === "track" && !/indoor/.test(normalize(text))
          ? [pickTrack(now)]
          : [sport];
      teams = data.teams.filter((t) => wanted.includes(t.sport) && (genders.length === 0 || genders.includes(t.gender)));
    }

    // 3. opponents (longest name first; unique first word as a fallback)
    const opponents: IndexOpponent[] = [];
    for (const { o, n } of oppNorms) {
      const next = takePhrase(rest, n);
      if (next !== null) {
        opponents.push(o);
        rest = next;
        continue;
      }
      const first = n.split(" ")[0]!;
      if (first.length >= 5 && oppFirstCounts.get(first) === 1 && !RESERVED.has(first)) {
        const n2 = takePhrase(rest, first);
        if (n2 !== null) {
          opponents.push(o);
          rest = n2;
        }
      }
    }

    // 4. athletes: full name, first name + last initial, unique last name, unique first name, then one typo
    const found: Array<{ a: IndexAthlete; pos: number }> = [];
    const seen = new Set<string>();
    const take = (a: IndexAthlete, phrase: string) => {
      const pos = rest.indexOf(` ${phrase} `);
      found.push({ a, pos });
      seen.add(a.id);
      rest = takePhrase(rest, phrase) ?? rest;
    };
    const full = [...data.athletes].sort((a, b) => b.name.length - a.name.length);
    for (const a of full) {
      const n = normalize(a.name).trim();
      if (rest.includes(` ${n} `)) take(a, n);
    }
    if (opts?.allowLastName !== false) {
      for (const a of data.athletes) {
        if (seen.has(a.id)) continue;
        const first = normalize(a.first).trim();
        const initial = normalize(a.last).trim().charAt(0);
        if (first.length >= 2 && initial && rest.includes(` ${first} ${initial} `)) take(a, `${first} ${initial}`);
      }
      for (const a of data.athletes) {
        if (seen.has(a.id)) continue;
        const last = normalize(a.last).trim();
        if (last.length < 4 || RESERVED.has(last) || lastCounts.get(last) !== 1) continue;
        if (rest.includes(` ${last} `)) take(a, last);
      }
      for (const a of data.athletes) {
        if (seen.has(a.id)) continue;
        const first = normalize(a.first).trim();
        if (first.length < 4 || RESERVED.has(first) || COMMON_WORDS.has(first) || firstCounts.get(first) !== 1) continue;
        if (rest.includes(` ${first} `)) take(a, first);
      }
      // one-letter typo on a long unique name ("papajany")
      const tokens = rest.trim().split(" ").filter((x) => x.length >= 6);
      for (const tok of tokens) {
        for (const a of data.athletes) {
          if (seen.has(a.id)) continue;
          for (const key of [normalize(a.last).trim(), normalize(a.first).trim()]) {
            const unique = key === normalize(a.last).trim() ? lastCounts.get(key) === 1 : firstCounts.get(key) === 1;
            if (key.length >= 6 && unique && !RESERVED.has(key) && withinOneEdit(tok, key)) {
              take(a, tok);
              break;
            }
          }
        }
      }
    }
    // a name shared by several athletes, with nothing to tell them apart
    let ambiguousAthletes: IndexAthlete[] = [];
    // (also when one other athlete was found: "aaron or henry p" still has an unresolved "aaron")
    if (opts?.allowLastName !== false && found.length <= 1) {
      for (const tok of rest.trim().split(" ")) {
        if (tok.length < 3 || RESERVED.has(tok) || COMMON_WORDS.has(tok)) continue;
        const group = data.athletes.filter((a) => normalize(a.first).trim() === tok || normalize(a.last).trim() === tok);
        if (group.length > 1) {
          ambiguousAthletes = group.slice(0, 5);
          break;
        }
      }
    }
    found.sort((x, y) => x.pos - y.pos);

    return { sport, gender, genders, ambiguousAthletes, teams, athletes: found.map((f) => f.a), opponents, self };
  }

  function suggest(text: string, limit = 5) {
    const q = normalize(text).trim();
    if (q.length < 2) return [];
    const out: Array<{ kind: "athlete" | "team"; id: string; label: string }> = [];
    for (const a of data.athletes) {
      if (normalize(a.name).includes(q)) out.push({ kind: "athlete", id: a.id, label: a.name });
      if (out.length >= limit) return out;
    }
    for (const t of data.teams) {
      if (normalize(t.label).includes(q)) out.push({ kind: "team", id: t.id, label: t.label });
      if (out.length >= limit) break;
    }
    return out;
  }

  return {
    data,
    extract,
    teamById: (id) => teamsById.get(id),
    athleteById: (id) => athletesById.get(id),
    suggest,
  };
}

/** Every sport mentioned in the text (for questions like "who plays both soccer and track"). */
export function allSportsIn(text: string): SportName[] {
  let rest = normalize(text);
  const out: SportName[] = [];
  const all = SPORT_PHRASES.flatMap(([s, ps]) => ps.map((p) => [s, p] as const)).sort((a, b) => b[1].length - a[1].length);
  for (const [s, p] of all) {
    const next = takePhrase(rest, p);
    if (next !== null) {
      if (!out.includes(s)) out.push(s);
      rest = next;
    }
  }
  return out;
}

/** Bare "track" means indoor in winter and outdoor in spring. */
function pickTrack(now: Date): SportName {
  return getActiveSeasonForDate(now) === "spring" ? "outdoor_track" : "track";
}

const TTL_MS = process.env.NODE_ENV === "test" ? 0 : 5 * 60 * 1000;
let cached: { index: NameIndex; at: number } | null = null;
let loading: Promise<NameIndex> | null = null;

export function invalidateNameIndex(): void {
  cached = null;
}

/** One batch of queries: what each current team can answer (results, upcoming games, stats, roster). */
async function loadCaps(teamIds: string[]): Promise<Map<string, TeamCaps>> {
  const out = new Map<string, TeamCaps>();
  if (teamIds.length === 0) return out;
  const today = new Date().toISOString().slice(0, 10);
  const statTables = [gameStatInvasion, gameStatVolleyball, gameStatDiamond, gameStatRugby];
  const [games, rosters, ...stats] = await Promise.all([
    db
      .select({
        teamId: game.teamId,
        played: sql<number>`count(*) filter (where ${game.teamScore} is not null and ${game.opponentScore} is not null)`.mapWith(Number),
        upcoming: sql<number>`count(*) filter (where ${game.teamScore} is null and ${game.date} >= ${today})`.mapWith(Number),
      })
      .from(game)
      .where(and(inArray(game.teamId, teamIds), isNull(game.deletedAt)))
      .groupBy(game.teamId),
    db
      .select({ teamId: rosterEntry.teamId, n: sql<number>`count(*)`.mapWith(Number) })
      .from(rosterEntry)
      .where(inArray(rosterEntry.teamId, teamIds))
      .groupBy(rosterEntry.teamId),
    ...statTables.map((tbl) =>
      db
        .select({ teamId: game.teamId, n: sql<number>`count(distinct ${tbl.gameId})`.mapWith(Number) })
        .from(tbl)
        .innerJoin(game, sql`${tbl.gameId} = ${game.id}`)
        .where(and(inArray(game.teamId, teamIds), isNull(game.deletedAt)))
        .groupBy(game.teamId),
    ),
  ]);
  for (const id of teamIds) out.set(id, { played: 0, upcoming: 0, statGames: 0, rosterCount: 0 });
  for (const g of games) Object.assign(out.get(g.teamId)!, { played: g.played, upcoming: g.upcoming });
  for (const r of rosters) out.get(r.teamId)!.rosterCount = r.n;
  for (const rows of stats) for (const r of rows) out.get(r.teamId)!.statGames += r.n;
  return out;
}

async function load(): Promise<NameIndex> {
  const currentIds = [...(await getCurrentTeamIds())];
  const [athletes, teamRows, oppRows] = await Promise.all([
    db.select({ id: athlete.id, first: athlete.firstName, last: athlete.lastName }).from(athlete).where(eq(athlete.isHidden, false)), // hidden athletes never enter the AI name index (T1.5)
    currentIds.length
      ? db
          .select({ id: team.id, sport: team.sport, gender: team.gender, seasonLabel: season.label })
          .from(team)
          .innerJoin(season, eq(team.seasonId, season.id))
          .where(inArray(team.id, currentIds))
      : Promise.resolve([]),
    currentIds.length
      ? db
          .selectDistinct({ opponent: game.opponent })
          .from(game)
          .where(and(inArray(game.teamId, currentIds), isNull(game.deletedAt)))
      : Promise.resolve([]),
  ]);
  const caps = await loadCaps(currentIds);
  const eventRows = await Promise.all([
    db.selectDistinct({ n: gameStatTrackField.eventName }).from(gameStatTrackField),
  ]);
  const events = [...new Set(eventRows.flat().map((r) => r.n).filter((x): x is string => !!x))].sort();
  const oppNames = new Set<string>();
  for (const r of oppRows) {
    const n = formatOpponentName(r.opponent).trim();
    if (n) oppNames.add(n);
  }
  return buildIndex({
    teams: teamRows.map((t) => ({
      id: t.id,
      sport: t.sport as SportName,
      gender: t.gender as Gender,
      label: formatSportLabel(t.sport as SportName, t.gender as Gender),
      seasonLabel: t.seasonLabel,
      caps: caps.get(t.id),
    })),
    athletes: athletes.map((a) => ({ id: a.id, first: a.first, last: a.last, name: `${a.first} ${a.last}` })),
    opponents: [...oppNames].map((name) => ({ name })),
    events,
  });
}

export async function getNameIndex(): Promise<NameIndex> {
  if (cached && Date.now() - cached.at < TTL_MS) return cached.index;
  loading ??= load()
    .then((index) => {
      cached = { index, at: Date.now() };
      return index;
    })
    .finally(() => {
      loading = null;
    });
  return loading;
}
