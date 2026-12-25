import { formatDisplayDate } from "@/lib/game/format-date";
import { formatDuration } from "@/lib/game/labels";
import { formatEventName, formatFeetInches } from "@/lib/game/marks";
import type { PerformanceWidget, Seg } from "./types";
import { b, link, t, type Built } from "./templates";

export type MarkType = "time" | "distance" | "score";

export interface EventResult {
  athleteId: string;
  name: string;
  /** The athlete's best mark in the event. */
  value: number;
  place: number | null;
  gameId: string;
  date: string;
}

export interface EventGroup {
  /** Team label, e.g. "Boys Indoor Track". */
  label: string;
  teamId: string;
  /** The season(s) this group is from, e.g. "Winter 2025-26". */
  seasonLabel: string;
  /** Already sorted best first, one row per athlete. */
  rows: EventResult[];
}

/** Sprint times read as 7.04, longer times as 5:24.28, distances as 21'6.75", scores to two places. */
export function formatMark(value: number, type: MarkType): string {
  if (type === "time") return value < 60 ? value.toFixed(2) : formatDuration(value);
  if (type === "distance") return formatFeetInches(value);
  return value.toFixed(2);
}

/** Best first: lowest for times, highest for distances and scores. */
export function betterFirst(type: MarkType): (a: number, b: number) => number {
  return type === "time" ? (a, b) => a - b : (a, b) => b - a;
}

/** One best result per athlete, sorted best first. */
export function bestPerAthlete<T extends { athleteId: string; value: number }>(rows: T[], type: MarkType): T[] {
  const best = new Map<string, T>();
  const cmp = betterFirst(type);
  for (const r of rows) {
    const cur = best.get(r.athleteId);
    if (!cur || cmp(r.value, cur.value) < 0) best.set(r.athleteId, r);
  }
  return [...best.values()].sort((x, y) => cmp(x.value, y.value));
}

const superlative = (type: MarkType): string => (type === "time" ? "the fastest" : type === "score" ? "the highest scoring" : "the best");

const SHOWN = 5;

export function buildEvent(opts: {
  eventName: string;
  type: MarkType;
  seasonLabel: string;
  groups: EventGroup[];
  /** Meets with a recorded result across the groups. */
  meets: number;
  /** Athletes with a recorded result across the groups. */
  athletes: number;
}): Built<PerformanceWidget> {
  const { type, seasonLabel, groups } = opts;
  const eventName = formatEventName(opts.eventName); // "100 Meter Dash" shows as "100m"
  const markLabel = type === "time" ? "Time" : type === "score" ? "Score" : "Mark";
  const widget: PerformanceWidget = {
    kind: "performance",
    title: `${eventName}, ${seasonLabel}`,
    markLabel,
    groups: groups.map((g) => ({
      label: g.label,
      rows: g.rows.slice(0, SHOWN).map((r, i) => ({
        rank: i + 1,
        athleteId: r.athleteId,
        name: r.name,
        mark: formatMark(r.value, type),
        place: r.place,
        date: formatDisplayDate(r.date),
        href: `/box-score/${r.gameId}`,
      })),
    })),
    coverage: `Best result per athlete, from ${opts.meets} ${opts.meets === 1 ? "meet" : "meets"} with a recorded ${eventName} in ${seasonLabel}. ${opts.athletes} ${opts.athletes === 1 ? "athlete has" : "athletes have"} a result. Only meets entered on this site are counted.`,
  };
  const top = groups.map((g) => ({ g, first: g.rows[0]! }));
  const sentence: Seg[] = [];
  const first = top[0]!;
  sentence.push(link(first.first.name, `/athlete/${first.first.athleteId}`), t(` had ${superlative(type)} ${eventName} for ${first.g.label} in ${first.g.seasonLabel}, `), b(formatMark(first.first.value, type)), t("."));
  for (const x of top.slice(1)) {
    sentence.push(t(` For ${x.g.label}${x.g.seasonLabel === first.g.seasonLabel ? "" : ` (${x.g.seasonLabel})`} it was `), link(x.first.name, `/athlete/${x.first.athleteId}`), t(", "), b(formatMark(x.first.value, type)), t("."));
  }
  return { sentence, widget };
}

/** No result for the event in the asked season: say so, and say where results do exist. */
export function noEventResults(opts: { eventName: string; asked: string; otherSeasons: string[] }): Seg[] {
  const base = `No ${formatEventName(opts.eventName)} results are recorded for ${opts.asked}.`;
  if (opts.otherSeasons.length === 0) return [t(`${base} It has no recorded results in any season yet.`)];
  return [t(`${base} Results for it are recorded for ${opts.otherSeasons.join(" and ")}.`)];
}
