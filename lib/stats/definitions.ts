import type { StatShape, SportName } from "@/config/school.config";
import { statShapeBySport } from "@/config/school.config";

/**
 * One definition per stat, read by the search router, the judgment tier,
 * the widgets and the leader queries so a question and a page always show
 * the same number (AI-SEARCH-PLAN.md section 3, "The database is the product").
 */
export interface StatDef {
  /** Key in the rollup totals / stat table column (also the widget column key). */
  key: string;
  /** Short column header, e.g. "G". */
  abbr: string;
  /** Singular/plural noun used in sentences: "goals". */
  label: string;
  /** Question words that name this stat. */
  aliases: readonly string[];
  shapes: readonly StatShape[];
  /** Counting stat (summed) vs derived ratio. */
  kind: "count" | "ratio";
  /** For ratio stats: numerator / denominator keys. */
  ratio?: { num: string; den: string };
}

export const STAT_DEFS: readonly StatDef[] = [
  { key: "goals", abbr: "G", label: "goals", aliases: ["goal", "goals", "scored", "scorer", "scorers", "scoring"], shapes: ["invasion"], kind: "count" },
  { key: "assists", abbr: "A", label: "assists", aliases: ["assist", "assists", "dimes"], shapes: ["invasion", "volleyball"], kind: "count" },
  { key: "shots", abbr: "SH", label: "shots", aliases: ["shot", "shots"], shapes: ["invasion"], kind: "count" },
  { key: "saves", abbr: "SV", label: "saves", aliases: ["save", "saves", "saved"], shapes: ["invasion"], kind: "count" },
  { key: "kills", abbr: "K", label: "kills", aliases: ["kill", "kills"], shapes: ["volleyball"], kind: "count" },
  { key: "digs", abbr: "D", label: "digs", aliases: ["dig", "digs"], shapes: ["volleyball"], kind: "count" },
  { key: "aces", abbr: "ACE", label: "aces", aliases: ["ace", "aces"], shapes: ["volleyball"], kind: "count" },
  { key: "blocks", abbr: "BLK", label: "blocks", aliases: ["block", "blocks"], shapes: ["volleyball"], kind: "count" },
  { key: "hits", abbr: "H", label: "hits", aliases: ["hit", "hits"], shapes: ["diamond"], kind: "count" },
  { key: "runs", abbr: "R", label: "runs", aliases: ["run", "runs"], shapes: ["diamond"], kind: "count" },
  { key: "rbis", abbr: "RBI", label: "RBIs", aliases: ["rbi", "rbis"], shapes: ["diamond"], kind: "count" },
  { key: "walks", abbr: "BB", label: "walks", aliases: ["walk", "walks"], shapes: ["diamond"], kind: "count" },
  { key: "strikeouts", abbr: "K", label: "strikeouts", aliases: ["strikeout", "strikeouts"], shapes: ["diamond"], kind: "count" },
  { key: "tries", abbr: "T", label: "tries", aliases: ["try", "tries"], shapes: ["rugby"], kind: "count" },
  { key: "conversions", abbr: "CON", label: "conversions", aliases: ["conversion", "conversions"], shapes: ["rugby"], kind: "count" },
  { key: "penaltyGoals", abbr: "PG", label: "penalty goals", aliases: ["penalty goals", "penalty goal"], shapes: ["rugby"], kind: "count" },
  { key: "shotPct", abbr: "SH%", label: "shot percentage", aliases: ["shot pct", "shot percentage", "shooting percentage"], shapes: ["invasion"], kind: "ratio", ratio: { num: "goals", den: "shots" } },
];

/** Flat-numeric shapes that have per-athlete game rows the router can rank. */
export const LEADER_SHAPES: readonly StatShape[] = ["invasion", "volleyball", "diamond", "rugby"];

const BY_KEY = new Map(STAT_DEFS.map((d) => [d.key, d]));

export function getStatDef(key: string): StatDef | undefined {
  return BY_KEY.get(key);
}

export function statsForShape(shape: StatShape): StatDef[] {
  return STAT_DEFS.filter((d) => d.shapes.includes(shape));
}

export function statsForSport(sport: SportName): StatDef[] {
  return statsForShape(statShapeBySport[sport]);
}

/** Counting stats shown as columns in a leaders table (first three per shape). */
export function leaderColumns(shape: StatShape): StatDef[] {
  return statsForShape(shape).filter((d) => d.kind === "count").slice(0, 3);
}

/** The stat a question names, longest alias first so "penalty goals" beats "goals". */
export function findStatInText(text: string, shape?: StatShape): StatDef | null {
  const lower = ` ${text.toLowerCase().replace(/[^a-z0-9% ]+/g, " ")} `;
  const candidates = STAT_DEFS.filter((d) => !shape || d.shapes.includes(shape))
    .flatMap((d) => d.aliases.map((a) => ({ d, a })))
    .sort((x, y) => y.a.length - x.a.length);
  for (const { d, a } of candidates) {
    if (lower.includes(` ${a} `)) return d;
  }
  return null;
}

/** Value of one stat from totals, computing ratio stats. Returns null when not computable. */
export function statValue(def: StatDef, totals: Record<string, number>): number | null {
  if (def.kind === "ratio" && def.ratio) {
    const den = totals[def.ratio.den] ?? 0;
    if (den <= 0) return null;
    return (totals[def.ratio.num] ?? 0) / den;
  }
  return totals[def.key] ?? 0;
}

/** Formats a stat value for display: counts as integers, ratios as .341 style. */
export function formatStat(def: StatDef, value: number | null): string {
  if (value === null) return "-";
  if (def.kind === "ratio") {
    const s = value.toFixed(3);
    return value < 1 ? s.replace(/^0/, "") : s;
  }
  return String(value);
}

/** Minimum share of games that must have recorded stats before ranking or comparing (AI-SEARCH-PLAN.md section 4). */
export const COVERAGE_THRESHOLD = 0.7;
/** An athlete also needs at least this many recorded games to be compared. */
export const ATHLETE_MIN_GAMES = 5;

export function teamCoverageOk(recorded: number, played: number): boolean {
  return played > 0 && recorded / played >= COVERAGE_THRESHOLD;
}

export function athleteCoverageOk(recorded: number, played: number): boolean {
  return recorded >= ATHLETE_MIN_GAMES && played > 0 && recorded / played >= COVERAGE_THRESHOLD;
}
