import { computeTeamRecord, formatTeamRecord } from "@/lib/game/labels";
import { formatDisplayDate } from "@/lib/game/format-date";
import { formatStat, getStatDef, statValue, type StatDef } from "@/lib/stats/definitions";
import type {
  CompareWidget,
  LeadersWidget,
  MultiWidget,
  RecordWidget,
  ResultsWidget,
  RosterWidget,
  ScheduleWidget,
  ScoreWidget,
  Seg,
} from "./types";

/**
 * Sentence templates and widget builders (AI-SEARCH-PLAN.md section 3, "Answer format").
 * Pure functions: rows in, `{ sentence, widget }` out. A sentence never states a
 * number that is not in the widget beside it.
 */

export const t = (text: string): Seg => ({ t: text });
export const b = (text: string): Seg => ({ t: text, b: true });
export const link = (text: string, href: string): Seg => ({ t: text, href });

export interface SchedGame {
  gameId: string;
  opponent: string;
  date: string;
  homeAway: "home" | "away";
  status: string;
  teamScore: number | null;
  opponentScore: number | null;
}

const WEEKDAYS_LONG = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

function parts(iso: string): { y: number; m: number; d: number; wd: number } {
  const [y, m, d] = iso.split("-").map(Number) as [number, number, number];
  return { y, m, d, wd: new Date(Date.UTC(y, m - 1, d)).getUTCDay() };
}
/** "November 9th" (site-wide date format, see lib/game/format-date.ts). */
export function fmtShort(iso: string): string {
  return formatDisplayDate(iso);
}
/** "Friday, December 4th" */
export function fmtLong(iso: string): string {
  const p = parts(iso);
  return `${WEEKDAYS_LONG[p.wd]}, ${formatDisplayDate(iso)}`;
}
/** "November 9th" */
export function fmtDay(iso: string): string {
  return formatDisplayDate(iso);
}

export const isPlayed = (g: SchedGame): boolean => g.teamScore !== null && g.opponentScore !== null;
export function outcome(g: SchedGame): "W" | "L" | "T" | null {
  if (!isPlayed(g)) return null;
  return g.teamScore! > g.opponentScore! ? "W" : g.teamScore! < g.opponentScore! ? "L" : "T";
}
export const playedNewestFirst = (games: SchedGame[]): SchedGame[] =>
  games.filter(isPlayed).sort((a, c) => (a.date < c.date ? 1 : a.date > c.date ? -1 : 0));
export const upcomingOldestFirst = (games: SchedGame[], todayIso: string): SchedGame[] =>
  games.filter((g) => !isPlayed(g) && g.date >= todayIso && g.status !== "no_data_available").sort((a, c) => (a.date < c.date ? -1 : a.date > c.date ? 1 : 0));

const haLabel = (h: string) => (h === "away" ? "at" : "vs");
const score = (g: SchedGame) => `${g.teamScore}-${g.opponentScore}`;
const ordinal = (n: number): string => {
  const s = ["th", "st", "nd", "rd"];
  const v = n % 100;
  return `${n}${s[(v - 20) % 10] ?? s[v] ?? s[0]}`;
};

export interface Built<W> {
  sentence: Seg[];
  widget: W | null;
}

// ---------------------------------------------------------------- record

export function buildRecord(opts: { label: string; teamHref: string; games: SchedGame[] }): Built<RecordWidget> {
  const played = playedNewestFirst(opts.games);
  if (played.length === 0) {
    return { sentence: [t(`${opts.label} has no recorded results yet this season.`)], widget: null };
  }
  const rec = computeTeamRecord(played);
  const recText = formatTeamRecord(rec);
  const last = played[0]!;
  const lastOutcome = outcome(last)!;
  const verb = lastOutcome === "W" ? "beat" : lastOutcome === "L" ? "lost to" : "tied";
  const scored = played.reduce((s, g) => s + g.teamScore!, 0);
  const allowed = played.reduce((s, g) => s + g.opponentScore!, 0);
  const diff = scored - allowed;
  const sentence: Seg[] = [
    t(`${opts.label} is `),
    b(recText),
    t(` this season. In their last game they ${verb} `),
    link(`${last.opponent} ${score(last)}`, `/box-score/${last.gameId}`),
    t(` on ${fmtDay(last.date)}.`),
  ];
  return {
    sentence,
    widget: {
      kind: "record",
      title: opts.label,
      teamHref: opts.teamHref,
      tiles: [
        { value: recText, label: "Record" },
        { value: String(scored), label: "Scored" },
        { value: String(allowed), label: "Allowed" },
        { value: diff > 0 ? `+${diff}` : String(diff), label: "Difference" },
      ],
      last5: played.slice(0, 5).map((g) => ({
        result: outcome(g)!,
        score: score(g),
        opponent: g.opponent,
        href: `/box-score/${g.gameId}`,
      })),
    },
  };
}

// ------------------------------------------------------------------ last

export function buildLast(opts: {
  label: string;
  opponent: string | null;
  games: SchedGame[];
  askedWin: boolean;
  todayIso: string;
}): Built<ScoreWidget> {
  const vs = opts.opponent ? opts.opponent.toLowerCase() : null;
  const matching = opts.games.filter((g) => (vs ? g.opponent.toLowerCase().startsWith(vs) || g.opponent.toLowerCase().includes(vs) : true));
  const played = playedNewestFirst(matching);
  const g = played[0];
  if (!g) {
    if (vs) {
      const next = upcomingOldestFirst(matching, opts.todayIso)[0];
      if (next) {
        return {
          sentence: [t(`${opts.label} hasn't played ${next.opponent} yet. The game is on `), b(fmtLong(next.date)), t(".")],
          widget: null,
        };
      }
      return { sentence: [t(`${opts.label} has no game against ${opts.opponent} on this season's schedule.`)], widget: null };
    }
    return { sentence: [t(`${opts.label} has no recorded results yet this season.`)], widget: null };
  }
  const o = outcome(g)!;
  const verb = o === "W" ? "beat" : o === "L" ? "lost to" : "tied";
  const lead = opts.askedWin ? (o === "W" ? "Yes. " : o === "L" ? "No. " : "No, it was a tie. ") : "";
  const where = g.homeAway === "home" ? " at home" : " away";
  const sentence: Seg[] = [
    t(`${lead}${opts.label} ${verb} `),
    link(`${g.opponent} ${score(g)}`, `/box-score/${g.gameId}`),
    t(`${where} on ${fmtDay(g.date)}.`),
  ];
  const hasStats = ["stats_submitted", "corrected", "stats_synced"].includes(g.status);
  return {
    sentence,
    widget: {
      kind: "score",
      title: opts.label,
      date: fmtLong(g.date),
      home: { name: g.homeAway === "home" ? "Belmont" : g.opponent },
      away: { name: g.homeAway === "home" ? g.opponent : "Belmont" },
      score: g.homeAway === "home" ? score(g) : `${g.opponentScore}-${g.teamScore}`,
      status: "Final",
      href: `/box-score/${g.gameId}`,
      note: hasStats ? undefined : "Only the final score was recorded for this game.",
    },
  };
}

// ------------------------------------------------------------------ next

export function buildNext(opts: { label: string; teamHref: string; games: SchedGame[]; todayIso: string }): Built<ScheduleWidget> {
  const up = upcomingOldestFirst(opts.games, opts.todayIso);
  const first = up[0];
  if (!first) {
    return { sentence: [t(`${opts.label} has no upcoming games on the schedule.`)], widget: null };
  }
  const place = first.homeAway === "home" ? "at home" : "away";
  return {
    sentence: [t(`${opts.label} plays `), b(first.opponent), t(` ${place} on `), b(fmtLong(first.date)), t(".")],
    widget: {
      kind: "schedule",
      title: `${opts.label}, next games`,
      link: { label: "Full schedule", href: opts.teamHref },
      rows: up.slice(0, 4).map((g, i) => ({
        date: fmtShort(g.date),
        homeAway: haLabel(g.homeAway),
        opponent: g.opponent,
        href: `/box-score/${g.gameId}`,
        ask: i === 0,
      })),
    },
  };
}

// --------------------------------------------------------------- results

export function buildResults(opts: { label: string; teamHref: string; games: SchedGame[] }): Built<ResultsWidget> {
  const played = playedNewestFirst(opts.games);
  if (played.length === 0) {
    return { sentence: [t(`${opts.label} has no recorded results yet this season.`)], widget: null };
  }
  const rec = computeTeamRecord(played);
  const tiePart = rec.ties > 0 ? ` and tied ${rec.ties}` : "";
  const sentence: Seg[] = [
    t(`${opts.label} has won ${rec.wins}, lost ${rec.losses}${tiePart} of its ${played.length} ${played.length === 1 ? "game" : "games"} this season.`),
  ];
  const shown = played.slice(0, 5);
  return {
    sentence,
    widget: {
      kind: "results",
      title: `${opts.label} results`,
      link: { label: "Show full season", href: opts.teamHref },
      rows: shown.map((g) => ({
        date: fmtShort(g.date),
        homeAway: haLabel(g.homeAway),
        opponent: g.opponent,
        result: outcome(g)!,
        score: score(g),
        href: `/box-score/${g.gameId}`,
      })),
      note: played.length > shown.length ? `Showing the latest ${shown.length} of ${played.length} games.` : undefined,
    },
  };
}

// ---------------------------------------------------------------- roster

export function buildRoster(opts: {
  label: string;
  seasonLabel: string;
  roster: Array<{ id: string; firstName: string; lastName: string; jerseyNumber: number | null }>;
}): Built<RosterWidget> {
  if (opts.roster.length === 0) {
    return { sentence: [t(`${opts.label} has no players on its ${opts.seasonLabel} roster yet.`)], widget: null };
  }
  const players = [...opts.roster]
    .sort((a, c) => (a.jerseyNumber ?? 999) - (c.jerseyNumber ?? 999) || a.lastName.localeCompare(c.lastName))
    .map((r) => ({ id: r.id, name: `${r.firstName} ${r.lastName}`, number: r.jerseyNumber }));
  return {
    sentence: [t(`${opts.label} has `), b(`${players.length} ${players.length === 1 ? "player" : "players"}`), t(` on its ${opts.seasonLabel} roster.`)],
    widget: { kind: "roster", title: `${opts.label} roster`, count: players.length, players },
  };
}

// ----------------------------------------------------------------- multi

export function buildMulti(opts: {
  sportNames: string[];
  results: Array<{ athleteId: string; name: string; sports: string[] }>;
}): Built<MultiWidget> {
  const sports = opts.sportNames.length > 0 ? opts.sportNames.join(" and ") : "more than one sport";
  if (opts.results.length === 0) {
    return { sentence: [t(`No athletes are on rosters for ${sports} yet.`)], widget: null };
  }
  const n = opts.results.length;
  return {
    sentence: [b(`${n} ${n === 1 ? "athlete" : "athletes"}`), t(opts.sportNames.length > 0 ? ` ${n === 1 ? "is" : "are"} on rosters for both ${sports}.` : ` play more than one sport.`)],
    widget: {
      kind: "multi",
      title: opts.sportNames.length > 0 ? `${sports} athletes` : "Multi-sport athletes",
      rows: opts.results.map((r) => ({ id: r.athleteId, name: r.name, sports: r.sports })),
    },
  };
}

// --------------------------------------------------------------- leaders

export interface TeamStatRow {
  athleteId: string;
  name: string;
  /** Games with a stat row for this athlete. */
  gp: number;
  totals: Record<string, number>;
}

export interface LeadersInput {
  label: string;
  teamHref: string;
  columns: StatDef[];
  stat: StatDef;
  rows: TeamStatRow[];
  teamGamesPlayed: number;
  teamGamesRecorded: number;
  teamCoverageOk: boolean;
  /** One-athlete stat question ("How many goals has Riley scored?"). */
  focusAthleteId?: string;
}

export function coverageLine(recorded: number, played: number): string {
  return `Stats recorded for ${recorded} of ${played} ${played === 1 ? "game" : "games"}.`;
}

export function buildLeaders(i: LeadersInput): Built<LeadersWidget> {
  if (i.teamGamesPlayed === 0) {
    return { sentence: [t(`${i.label} hasn't played any games yet this season.`)], widget: null };
  }
  if (i.teamGamesRecorded === 0) {
    return {
      sentence: [t(`No player stats have been recorded for ${i.label} games yet, only final scores, so there are no ${i.stat.label} leaders to show.`)],
      widget: null,
    };
  }
  if (!i.teamCoverageOk) {
    return {
      sentence: [
        t(`Stats were recorded for only `),
        b(`${i.teamGamesRecorded} of ${i.teamGamesPlayed}`),
        t(` ${i.label} games, so there isn't enough to show ${i.stat.label} leaders yet.`),
      ],
      widget: null,
    };
  }
  const sorted = [...i.rows]
    .filter((r) => (statValue(i.stat, r.totals) ?? 0) > 0 || i.stat.kind === "count")
    .sort((a, c) => (statValue(i.stat, c.totals) ?? -1) - (statValue(i.stat, a.totals) ?? -1) || a.name.localeCompare(c.name));
  const widget: LeadersWidget = {
    kind: "leaders",
    title: `${i.label} leaders`,
    columns: i.columns.map((c) => ({ key: c.key, abbr: c.abbr, label: c.label })),
    defaultSort: i.stat.key,
    rows: sorted.map((r) => ({
      athleteId: r.athleteId,
      name: r.name,
      gp: r.gp,
      values: Object.fromEntries(i.columns.map((c) => [c.key, statValue(c, r.totals) ?? 0])),
    })),
    coverage: coverageLine(i.teamGamesRecorded, i.teamGamesPlayed),
    teamHref: i.teamHref,
  };
  const fmt = (r: TeamStatRow) => formatStat(i.stat, statValue(i.stat, r.totals));

  if (i.focusAthleteId) {
    const idx = sorted.findIndex((r) => r.athleteId === i.focusAthleteId);
    if (idx === -1) {
      return { sentence: [t(`No ${i.stat.label} are recorded for this athlete yet.`)], widget };
    }
    const r = sorted[idx]!;
    return {
      sentence: [
        link(r.name, `/athlete/${r.athleteId}`),
        t(` has `),
        b(`${fmt(r)} ${i.stat.label}`),
        t(` this season, ${ordinal(idx + 1)} on ${i.label}.`),
      ],
      widget,
    };
  }

  const top = sorted[0];
  if (!top || (statValue(i.stat, top.totals) ?? 0) <= 0) {
    return { sentence: [t(`No ${i.stat.label} are recorded for ${i.label} yet.`)], widget: null };
  }
  const topVal = statValue(i.stat, top.totals);
  const tied = sorted.filter((r) => statValue(i.stat, r.totals) === topVal);
  if (tied.length > 1) {
    const names = tied.slice(0, 3).map((r) => r.name);
    const joined = names.length === 2 ? `${names[0]} and ${names[1]}` : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
    return {
      sentence: [t(`${joined} are tied for the ${i.label} lead with `), b(`${fmt(top)} ${i.stat.label}`), t(` this season.`)],
      widget,
    };
  }
  const second = sorted[1];
  const sentence: Seg[] = [
    link(top.name, `/athlete/${top.athleteId}`),
    t(` leads ${i.label} with `),
    b(`${fmt(top)} ${i.stat.label}`),
    t(` this season.`),
  ];
  if (second && (statValue(i.stat, second.totals) ?? 0) > 0) {
    sentence.push(t(` ${second.name} is next with ${fmt(second)}.`));
  }
  return { sentence, widget };
}

// --------------------------------------------------------------- compare

export interface CompareSide {
  athleteId: string;
  name: string;
  /** Team label, e.g. "Boys Soccer". */
  teamLabel: string;
  gamesPlayed: number;
  gamesRecorded: number;
  /** Null when the sport's stats are not flat counts. */
  totals: Record<string, number> | null;
  coverageOk: boolean;
}

/** The per-stat rows shared by the compare widget and the judgment prompt. */
export function compareRows(a: CompareSide, c: CompareSide, columns: StatDef[]): CompareWidget["rows"] {
  const rows: CompareWidget["rows"] = [];
  for (const def of columns) {
    const av = a.coverageOk && a.totals ? statValue(def, a.totals) : null;
    const cv = c.coverageOk && c.totals ? statValue(def, c.totals) : null;
    rows.push({
      label: def.kind === "ratio" ? def.label.replace(/^./, (x) => x.toUpperCase()) : def.label.replace(/^./, (x) => x.toUpperCase()),
      a: av === null ? null : formatStat(def, av),
      b: cv === null ? null : formatStat(def, cv),
      aBest: av !== null && cv !== null && av > cv,
      bBest: av !== null && cv !== null && cv > av,
    });
  }
  // per-game rate for the first counting stat
  const first = columns.find((d) => d.kind === "count");
  if (first) {
    const rate = (s: CompareSide) => (s.coverageOk && s.totals && s.gamesRecorded > 0 ? (s.totals[first.key] ?? 0) / s.gamesRecorded : null);
    const ar = rate(a);
    const cr = rate(c);
    const f = (v: number | null) => (v === null ? null : v.toFixed(2).replace(/^0\./, "."));
    rows.push({
      label: `${first.label.replace(/^./, (x) => x.toUpperCase())} per game`,
      a: f(ar),
      b: f(cr),
      aBest: ar !== null && cr !== null && Number(ar.toFixed(2)) > Number(cr.toFixed(2)),
      bBest: ar !== null && cr !== null && Number(cr.toFixed(2)) > Number(ar.toFixed(2)),
    });
  }
  return rows;
}

export function compareCoverage(a: CompareSide, c: CompareSide): string {
  const fmt = (s: CompareSide) => `${s.gamesRecorded} of ${s.gamesPlayed}`;
  const short = [a, c].filter((s) => !s.coverageOk);
  if (short.length === 0) {
    return `Stats recorded for ${fmt(a)} games for ${a.name} and ${fmt(c)} for ${c.name}.`;
  }
  return short
    .map((s) => `${s.name} has stats for ${fmt(s)} games and needs at least 70% of them, and at least 5 games, before they can be compared.`)
    .join(" ");
}

export function buildCompareAthletes(a: CompareSide, c: CompareSide, columns: StatDef[], sameShape: boolean): Built<CompareWidget> {
  const useColumns = sameShape ? columns : [];
  const rows = sameShape
    ? compareRows(a, c, useColumns)
    : [];
  const widget: CompareWidget = {
    kind: "compare",
    title: `${a.name} and ${c.name}`,
    subtitle: sameShape ? a.teamLabel : undefined,
    head: [
      { name: a.name, sub: a.teamLabel, href: `/athlete/${a.athleteId}` },
      { name: c.name, sub: c.teamLabel, href: `/athlete/${c.athleteId}` },
    ],
    rows,
    coverage: compareCoverage(a, c),
  };
  if (!a.coverageOk || !c.coverageOk) {
    const short = [a, c].filter((s) => !s.coverageOk);
    return {
      sentence: [
        t(`I can't make a fair comparison yet. Stats are recorded for `),
        b(`${a.gamesRecorded} of ${a.gamesPlayed}`),
        t(` of ${a.name}'s games and `),
        b(`${c.gamesRecorded} of ${c.gamesPlayed}`),
        t(` of ${c.name}'s, and ${short.map((s) => s.name).join(" and ")} ${short.length === 1 ? "is" : "are"} short of what's needed.`),
      ],
      widget,
    };
  }
  if (!sameShape || rows.length === 0) {
    return {
      sentence: [t(`${a.name} and ${c.name} play different sports, so their stats can't be lined up stat by stat.`)],
      widget,
    };
  }
  const clauses: Seg[] = [];
  let first = true;
  for (const def of useColumns.filter((d) => d.kind === "count").slice(0, 2)) {
    const av = a.totals![def.key] ?? 0;
    const cv = c.totals![def.key] ?? 0;
    if (av === cv) continue;
    const winner = av > cv ? a : c;
    const hi = Math.max(av, cv);
    const lo = Math.min(av, cv);
    if (!first && clauses.length > 0) clauses.push(t(" "));
    clauses.push(t(`${winner.name} has more ${def.label}${first ? " this season" : ""}, `));
    clauses.push(first ? b(`${hi} to ${lo}`) : t(`${hi} to ${lo}`));
    clauses.push(t("."));
    first = false;
  }
  if (clauses.length === 0) clauses.push(t(`${a.name} and ${c.name} are even on the stats shown.`));
  return { sentence: clauses, widget };
}

export interface TeamSide {
  label: string;
  games: SchedGame[];
}

export function buildCompareTeams(a: TeamSide, c: TeamSide, opts: { verdict?: boolean } = {}): Built<CompareWidget> {
  const pa = playedNewestFirst(a.games);
  const pc = playedNewestFirst(c.games);
  if (pa.length === 0 || pc.length === 0) {
    return { sentence: [t("Both teams need recorded results before they can be compared.")], widget: null };
  }
  const ra = computeTeamRecord(pa);
  const rc = computeTeamRecord(pc);
  const sum = (g: SchedGame[], k: "teamScore" | "opponentScore") => g.reduce((s, x) => s + (x[k] ?? 0), 0);
  const sa = sum(pa, "teamScore");
  const sc = sum(pc, "teamScore");
  const aa = sum(pa, "opponentScore");
  const ac = sum(pc, "opponentScore");
  // win percentage counts a tie as half a win
  const pct = (r: { wins: number; losses: number; ties: number }) => (r.wins + r.ties / 2) / Math.max(1, r.wins + r.losses + r.ties);
  const fa = pct(ra).toFixed(3).replace(/^0/, "");
  const fc = pct(rc).toFixed(3).replace(/^0/, "");
  const row = (label: string, x: number, y: number, lowerBetter = false): CompareWidget["rows"][number] => ({
    label,
    a: String(x),
    b: String(y),
    aBest: lowerBetter ? x < y : x > y,
    bBest: lowerBetter ? y < x : y > x,
  });
  const diff = (x: number) => (x > 0 ? `+${x}` : String(x));
  const sentence: Seg[] = [t(`${a.label} is `), b(formatTeamRecord(ra)), t(` and ${c.label} is `), b(formatTeamRecord(rc)), t(" this season.")];
  if (opts.verdict) {
    const pa2 = pct(ra);
    const pc2 = pct(rc);
    if (Math.abs(pa2 - pc2) < 0.0005) {
      sentence.push(t(` They are even on win percentage at ${fa}.`));
    } else {
      const better = pa2 > pc2 ? a : c;
      const worse = pa2 > pc2 ? c : a;
      sentence.push(t(` On win percentage, ${better.label} has the better season, ${pa2 > pc2 ? fa : fc} to ${pa2 > pc2 ? fc : fa} for ${worse.label}.`));
    }
  }
  return {
    sentence,
    widget: {
      kind: "compare",
      title: `${a.label} and ${c.label}`,
      head: [{ name: a.label }, { name: c.label }],
      rows: [
        { label: "Record", a: formatTeamRecord(ra), b: formatTeamRecord(rc), aBest: pct(ra) > pct(rc), bBest: pct(rc) > pct(ra) },
        { label: "Win pct", a: fa, b: fc, aBest: pct(ra) > pct(rc), bBest: pct(rc) > pct(ra) },
        row("Games played", pa.length, pc.length),
        row("Scored", sa, sc),
        row("Allowed", aa, ac, true),
        { label: "Difference", a: diff(sa - aa), b: diff(sc - ac), aBest: sa - aa > sc - ac, bBest: sc - ac > sa - aa },
      ],
      coverage: `Based on ${pa.length} games played for ${a.label} and ${pc.length} for ${c.label}. A tie counts as half a win.`,
    },
  };
}


/** Looks up display info for a stat key; used by the judgment prompt. */
export function statLabel(key: string): string {
  return getStatDef(key)?.label ?? key;
}
