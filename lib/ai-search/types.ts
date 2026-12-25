/**
 * Shared shapes for the AI search API and the chat UI. Widgets are plain
 * JSON built by the server from database rows; the model never writes them.
 */

export type Shape =
  | "record"
  | "last"
  | "next"
  | "results"
  | "leaders"
  | "compare"
  | "roster"
  | "multi"
  | "player"
  | "event"
  | "judgment";

export const ROUTER_SHAPES: readonly Shape[] = [
  "record",
  "last",
  "next",
  "results",
  "leaders",
  "compare",
  "roster",
  "multi",
  "player",
  "event",
  "judgment",
];

/** A piece of an answer sentence. Never HTML: the client renders text, bold and links. */
export interface Seg {
  t: string;
  b?: boolean;
  href?: string;
}

export interface CoverageNote {
  /** Plain text with `{{b:...}}` free: rendered as one line under the widget. */
  text: string;
}

export interface LeadersWidget {
  kind: "leaders";
  title: string;
  columns: Array<{ key: string; abbr: string; label: string }>;
  defaultSort: string;
  rows: Array<{
    athleteId: string;
    name: string;
    gp: number;
    values: Record<string, number>;
  }>;
  coverage: string;
  teamHref: string;
}

export interface RecordWidget {
  kind: "record";
  title: string;
  teamHref: string | null;
  tiles: Array<{ value: string; label: string }>;
  last5: Array<{ result: "W" | "L" | "T"; score: string; opponent: string; href: string }>;
  note?: string;
}

export interface ScoreWidget {
  kind: "score";
  title: string;
  date: string;
  home: { name: string; sub?: string };
  away: { name: string; sub?: string };
  score: string;
  status: string;
  href: string;
  note?: string;
}

export interface ScheduleWidget {
  kind: "schedule";
  title: string;
  link: { label: string; href: string };
  rows: Array<{ date: string; homeAway: string; opponent: string; href: string; ask: boolean }>;
}

export interface ResultsWidget {
  kind: "results";
  title: string;
  link: { label: string; href: string };
  rows: Array<{
    date: string;
    homeAway: string;
    opponent: string;
    result: "W" | "L" | "T";
    score: string;
    href: string;
  }>;
  note?: string;
}

export interface RosterWidget {
  kind: "roster";
  title: string;
  count: number;
  players: Array<{ id: string; name: string; number: number | null }>;
}

export interface MultiWidget {
  kind: "multi";
  title: string;
  rows: Array<{ id: string; name: string; sports: string[] }>;
}

export interface CompareWidget {
  kind: "compare";
  title: string;
  subtitle?: string;
  head: Array<{ name: string; sub?: string; href?: string }>;
  /** `a`/`b` are display strings, null means no stats; `aBest`/`bBest` mark the better value. */
  rows: Array<{ label: string; a: string | null; b: string | null; aBest: boolean; bBest: boolean }>;
  coverage: string;
}

export interface PlayerWidget {
  kind: "player";
  name: string;
  href: string;
  /** "Grade 11", "Class of 2027" or null. */
  classLabel: string | null;
  teams: Array<{
    label: string;
    href: string;
    jersey: number | null;
    seasonLabel: string;
    /** Big-number tiles: totals for counting sports, event and meet counts for log sports. */
    tiles: Array<{ value: string; label: string }>;
    /** Best marks (log sports) or recent game lines (counting sports), newest first. */
    lines: Array<{ label: string; value: string; href?: string }>;
    linesTitle: string;
    coverage: string;
  }>;
}

export interface PerformanceWidget {
  kind: "performance";
  title: string;
  /** "Time", "Mark" or "Score". */
  markLabel: string;
  groups: Array<{
    label: string;
    rows: Array<{ rank: number; athleteId: string; name: string; mark: string; place: number | null; date: string; href: string }>;
  }>;
  coverage: string;
}

export type Widget =
  | LeadersWidget
  | RecordWidget
  | ScoreWidget
  | ScheduleWidget
  | ResultsWidget
  | RosterWidget
  | MultiWidget
  | CompareWidget
  | PlayerWidget
  | PerformanceWidget;

/** Entities of one answer, sent back by the browser as follow-up context. Never answer text. */
export interface ContextEntry {
  shape: Shape;
  teamId?: string;
  athleteIds?: string[];
  gameId?: string;
}

/** "ai" = Gemini-only mode: the answer is Markdown written by Gemini (see lib/ai-search/gemini-answer.ts). */
export type AnswerKind = "router" | "judgment" | "decline" | "limit" | "clarify" | "ai";

export interface Answer {
  kind: AnswerKind;
  /** The sentence (or notice paragraph) above the widget. Empty for "ai" answers, which use `markdown`. */
  sentence: Seg[];
  /** "ai" answers only: Gemini's reply as Markdown. The chat page renders it. */
  markdown?: string;
  /** Secondary notice line for `limit` answers. */
  detail?: string;
  widget: Widget | null;
  source: { label: string; href: string } | null;
  /** Router answers: `/search?q=...` is shareable. Null for judgments, declines and limits. */
  shareQuery: string | null;
  chips: string[];
  context: ContextEntry | null;
}

export interface SearchApiResponse extends Answer {
  /** Whether "who's better" style answers are currently available. */
  judgmentAvailable: boolean;
}

export interface SearchRequestBody {
  question: string;
  context?: ContextEntry[];
}

export interface AutocompleteSuggestion {
  kind: "athlete" | "team" | "game" | "question";
  id: string;
  label: string;
  url: string;
  /** Present for games and teams, so the dropdown can show the sport icon. */
  sport?: string;
  gender?: string;
}

export const DECLINE_MESSAGE =
  "I don't have enough data yet to make that conclusion. Try asking me another question!";

export const LIMIT_MESSAGE =
  "Written answers are at their daily limit. Try again tomorrow.";
export const LIMIT_DETAIL =
  "Records, scores, schedules, rosters and stat tables still work.";

export const MAX_QUESTION_LENGTH = 200;
