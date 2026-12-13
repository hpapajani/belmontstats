import { formatMark } from "./event-templates";
import { formatEventName } from "@/lib/game/marks";
import { statsForShape } from "@/lib/stats/definitions";
import type { StatShape } from "@/config/school.config";
import type { CompareWidget, PlayerWidget, Seg } from "./types";
import { b, link, t, type Built } from "./templates";

/**
 * Pure builders for the player widget and for comparing athletes in sports
 * whose results are times and marks (track, cross country)
 * or mixed sports. Rows in, `{ sentence, widget }` out, like templates.ts.
 */

export interface LogEntry {
  gameId: string;
  date: string;
  opponent: string;
  eventName?: string;
  resultType?: "time" | "distance";
  resultValue?: number;
  place: number | null;
}

export type PlayerSummary =
  | { kind: "totals"; totals: Record<string, number> }
  | { kind: "log"; entries: LogEntry[] }
  | { kind: "record"; wins: number; losses: number; setsWon?: number; setsLost?: number };

export interface PlayerTeamInput {
  label: string;
  href: string;
  jersey: number | null;
  seasonLabel: string;
  shape: StatShape;
  gamesPlayed: number;
  gamesRecorded: number;
  summary: PlayerSummary;
  /** Newest-first game lines for counting sports. */
  recent: Array<{ label: string; value: string; href?: string }>;
}

export interface BestMark {
  event: string;
  value: number;
  resultType?: "time" | "distance";
  place: number | null;
  gameId: string;
}

/** Distance (and score) marks are better when higher; times are better when lower. */
export const lowerIsBetter = (type: BestMark["resultType"]): boolean => type === "time";

const EVENT_FALLBACK = "Race";

/** Best result per event: fastest time, longest distance, highest score. */
export function bestByEvent(entries: LogEntry[]): BestMark[] {
  const best = new Map<string, BestMark>();
  for (const e of entries) {
    if (typeof e.resultValue !== "number") continue;
    const event = e.eventName ? formatEventName(e.eventName) : EVENT_FALLBACK; // short name, so "100 Meter Dash" and "100m" are one event
    const cur = best.get(event);
    const better = !cur || (lowerIsBetter(e.resultType) ? e.resultValue < cur.value : e.resultValue > cur.value);
    if (better) best.set(event, { event, value: e.resultValue, resultType: e.resultType, place: e.place, gameId: e.gameId });
  }
  return [...best.values()].sort((x, y) => x.event.localeCompare(y.event, undefined, { numeric: true }));
}

export const markText = (m: Pick<BestMark, "value" | "resultType">): string => formatMark(m.value, m.resultType ?? "score");

const ordinal = (n: number): string => {
  const v = n % 100;
  if (v >= 11 && v <= 13) return `${n}th`;
  return `${n}${["th", "st", "nd", "rd"][n % 10] ?? "th"}`;
};

function playerTeam(team: PlayerTeamInput): PlayerWidget["teams"][number] {
  const coverage = `Stats recorded for ${team.gamesRecorded} of ${team.gamesPlayed} games.`;
  const s = team.summary;
  if (s.kind === "totals") {
    const defs = statsForShape(team.shape).filter((d) => d.kind === "count").slice(0, 4);
    const tiles = defs.map((d) => ({ value: String(s.totals[d.key] ?? 0), label: d.abbr }));
    tiles.push({ value: String(team.gamesRecorded), label: "GP" });
    return { label: team.label, href: team.href, jersey: team.jersey, seasonLabel: team.seasonLabel, tiles, lines: team.recent, linesTitle: "Recent games", coverage };
  }
  if (s.kind === "record") {
    const tiles = [{ value: `${s.wins}-${s.losses}`, label: "Record" }];
    if (s.setsWon !== undefined && s.setsLost !== undefined) tiles.push({ value: `${s.setsWon}-${s.setsLost}`, label: "Sets" });
    return { label: team.label, href: team.href, jersey: team.jersey, seasonLabel: team.seasonLabel, tiles, lines: [], linesTitle: "", coverage };
  }
  const marks = bestByEvent(s.entries);
  const places = s.entries.map((e) => e.place).filter((x): x is number => typeof x === "number");
  const tiles = [
    { value: String(marks.length), label: marks.length === 1 ? "Event" : "Events" },
    { value: String(team.gamesRecorded), label: team.gamesRecorded === 1 ? "Meet" : "Meets" },
  ];
  if (places.length > 0) tiles.push({ value: ordinal(Math.min(...places)), label: "Best place" });
  const lines = marks.slice(0, 8).map((m) => ({
    label: m.event,
    value: `${markText(m)}${m.place ? `, ${ordinal(m.place)}` : ""}`,
    href: `/box-score/${m.gameId}`,
  }));
  return {
    label: team.label,
    href: team.href,
    jersey: team.jersey,
    seasonLabel: team.seasonLabel,
    tiles,
    lines,
    linesTitle: "Best marks",
    coverage: `Results recorded for ${team.gamesRecorded} of ${team.gamesPlayed} meets.`,
  };
}

export function buildPlayer(opts: { name: string; href: string; classLabel: string | null; teams: PlayerTeamInput[] }): Built<PlayerWidget> {
  const teams = opts.teams.map(playerTeam);
  const widget: PlayerWidget = { kind: "player", name: opts.name, href: opts.href, classLabel: opts.classLabel, teams };
  const sentence: Seg[] = [link(opts.name, opts.href)];
  if (opts.classLabel) sentence.push(t(` (${opts.classLabel})`));
  if (teams.length === 0) {
    sentence.push(t(" is not on a team roster yet."));
    return { sentence, widget };
  }
  sentence.push(t(` is on ${teams.map((x) => x.label).join(" and ")}.`));
  const first = teams[0]!;
  const withData = opts.teams[0]!;
  if (withData.gamesRecorded === 0) {
    sentence.push(t(" No stats have been recorded for them yet."));
  } else if (withData.summary.kind === "totals") {
    const shown = first.tiles.filter((x) => x.label !== "GP" && x.value !== "0").slice(0, 3);
    if (shown.length > 0) {
      sentence.push(t(" This season: "));
      shown.forEach((x, i) => {
        sentence.push(b(`${x.value} ${x.label}`));
        if (i < shown.length - 1) sentence.push(t(", "));
      });
      sentence.push(t(` in ${first.tiles.find((x) => x.label === "GP")!.value} games with stats.`));
    }
  } else if (withData.summary.kind === "log") {
    const ev = first.tiles.find((x) => x.label.startsWith("Event"))!.value;
    const meets = first.tiles.find((x) => x.label.startsWith("Meet"))!.value;
    sentence.push(t(" Results are recorded in "), b(`${ev} ${Number(ev) === 1 ? "event" : "events"}`), t(` over ${meets} ${Number(meets) === 1 ? "meet" : "meets"}.`));
  }
  return { sentence, widget };
}

// ------------------------------------------------------------- compare

export interface LogSide {
  athleteId: string;
  name: string;
  teamLabel: string;
  entries: LogEntry[];
  gamesPlayed: number;
  gamesRecorded: number;
}

const resultsCoverage = (a: LogSide, c: LogSide): string =>
  `Results recorded for ${a.gamesRecorded} of ${a.gamesPlayed} meets for ${a.name} and ${c.gamesRecorded} of ${c.gamesPlayed} for ${c.name}.`;

/** Two athletes in time-and-mark sports: best mark per shared event. */
export function buildCompareLog(a: LogSide, c: LogSide): Built<CompareWidget> {
  const ma = bestByEvent(a.entries);
  const mc = bestByEvent(c.entries);
  const head = [
    { name: a.name, sub: a.teamLabel, href: `/athlete/${a.athleteId}` },
    { name: c.name, sub: c.teamLabel, href: `/athlete/${c.athleteId}` },
  ];
  if (ma.length === 0 || mc.length === 0) {
    const none = [ma.length === 0 ? a : null, mc.length === 0 ? c : null].filter((x): x is LogSide => x !== null);
    return {
      sentence: [t(`${none.map((x) => x.name).join(" and ")} ${none.length === 1 ? "has" : "have"} no recorded results yet, so there is nothing to compare.`)],
      widget: null,
    };
  }
  const shared = ma.filter((x) => mc.some((y) => y.event === x.event));
  const rows: CompareWidget["rows"] = [];
  let winsA = 0;
  let winsC = 0;
  for (const x of shared) {
    const y = mc.find((m) => m.event === x.event)!;
    const aWins = lowerIsBetter(x.resultType) ? x.value < y.value : x.value > y.value;
    const cWins = lowerIsBetter(x.resultType) ? y.value < x.value : y.value > x.value;
    if (aWins) winsA++;
    if (cWins) winsC++;
    rows.push({ label: x.event, a: markText(x), b: markText(y), aBest: aWins, bBest: cWins });
  }
  rows.push({ label: "Events", a: String(ma.length), b: String(mc.length), aBest: false, bBest: false });
  rows.push({ label: "Meets", a: String(a.gamesRecorded), b: String(c.gamesRecorded), aBest: false, bBest: false });
  const widget: CompareWidget = {
    kind: "compare",
    title: `${a.name} and ${c.name}`,
    subtitle: a.teamLabel === c.teamLabel ? a.teamLabel : undefined,
    head,
    rows,
    coverage:
      shared.length > 0
        ? `Best mark per event this season, across ${shared.length} shared ${shared.length === 1 ? "event" : "events"}. ${resultsCoverage(a, c)}`
        : resultsCoverage(a, c),
  };
  if (shared.length === 0) {
    return {
      sentence: [t(`${a.name} and ${c.name} have not competed in the same events, so there is no head-to-head. Here is what each has recorded.`)],
      widget,
    };
  }
  if (winsA === winsC) {
    return { sentence: [t(`${a.name} and ${c.name} are even across their `), b(`${shared.length} shared ${shared.length === 1 ? "event" : "events"}`), t(".")], widget };
  }
  const lead = winsA > winsC ? a : c;
  const other = winsA > winsC ? c : a;
  const w = Math.max(winsA, winsC);
  return {
    sentence: [b(lead.name), t(` has the better mark in `), b(`${w} of ${shared.length}`), t(` shared ${shared.length === 1 ? "event" : "events"} against ${other.name}.`)],
    widget,
  };
}

export interface MixedSide {
  athleteId: string;
  name: string;
  teamLabel: string;
  gamesPlayed: number;
  gamesRecorded: number;
  /** One short line of season numbers, e.g. "14 G, 6 A" or "3 events". */
  seasonLine: string;
}

/** Two athletes in sports whose stats cannot be lined up. Honest, with each side's numbers. */
export function buildCompareMixed(a: MixedSide, c: MixedSide): Built<CompareWidget> {
  const widget: CompareWidget = {
    kind: "compare",
    title: `${a.name} and ${c.name}`,
    head: [
      { name: a.name, sub: a.teamLabel, href: `/athlete/${a.athleteId}` },
      { name: c.name, sub: c.teamLabel, href: `/athlete/${c.athleteId}` },
    ],
    rows: [
      { label: "Team", a: a.teamLabel, b: c.teamLabel, aBest: false, bBest: false },
      { label: "Season", a: a.seasonLine, b: c.seasonLine, aBest: false, bBest: false },
      { label: "Games with results", a: `${a.gamesRecorded} of ${a.gamesPlayed}`, b: `${c.gamesRecorded} of ${c.gamesPlayed}`, aBest: false, bBest: false },
    ],
    coverage: "Counting stats and race times use different scales, so they are shown side by side and not ranked.",
  };
  return {
    sentence: [t(`${a.name} is on ${a.teamLabel} and ${c.name} is on ${c.teamLabel}, so there is no fair way to rank them on stats. Here is what each has recorded.`)],
    widget,
  };
}
