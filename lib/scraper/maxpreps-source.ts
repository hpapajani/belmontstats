import { schoolConfig } from "@/config/school.config";
import { politeFetch } from "./polite-fetch";
import type { ExternalGame, ExternalScheduleSource } from "./types";

// Requests go through `politeFetch` (lib/scraper/polite-fetch.ts): it sends an
// honest "BelmontStatsBot" User-Agent (legal audit T1.9, finding F7; this file
// used to pose as Chrome) and checks MaxPreps' robots.txt first (T1.10).

const MONTH_NUMBER: Record<string, number> = {
  january: 1,
  february: 2,
  march: 3,
  april: 4,
  may: 5,
  june: 6,
  july: 7,
  august: 8,
  september: 9,
  october: 10,
  november: 11,
  december: 12,
};

/**
 * MaxPreps team pages are Next.js-SSR'd with a `__NEXT_DATA__` script tag
 * embedding the page's props as JSON — a plain `fetch` sees the same data
 * a browser would, no headless browser needed. This supersedes the
 * original KNOWN GAP note's "client-rendered app" assumption, confirmed
 * against Belmont's real pages (Phase 9, 2026-09-10).
 *
 * The embedded `pageProps.contests` array is itself an undocumented,
 * unlabeled positional-tuple internal format that could change shape
 * without notice — parsing it by index would be fragile and unverifiable.
 * Instead, this parses the human-readable description sentence MaxPreps
 * generates for each contest (e.g. "On 8/24, the Belmont varsity soccer
 * team lost their away non-conference match against Merrimack Valley
 * (Penacook, NH) by a score of 5-0."). That sentence is the more stable
 * surface: it's rendered to real users, so a MaxPreps redesign is far
 * more likely to preserve its wording than its internal JSON shape. A
 * contest whose sentence matches none of the 3 known patterns is skipped
 * and logged (FR-016) rather than guessed at.
 *
 * Serves both the ongoing schedule sync (current season, `teamSourceUrl`
 * with no season suffix — every contest state matters, including
 * not-yet-played) and the historical backfill scripts (a specific past
 * season, `teamSourceUrl` ending `.../{yy}-{yy+1}/schedule/` — only
 * completed-with-score contests are useful, FR-012). One parser serves
 * both: it returns every contest it can confidently parse; the caller
 * decides what to do with games that have no score yet.
 */
export const maxPrepsSource: ExternalScheduleSource = {
  async fetchSchedule({ teamSourceUrl }) {
    const scheduleUrl = toScheduleUrl(teamSourceUrl);
    const response = await politeFetch(scheduleUrl);
    if (!response.ok) {
      throw new Error(
        `MaxPreps request failed: ${response.status} ${response.statusText}`,
      );
    }
    const html = await response.text();
    return parseMaxPrepsSchedule(html, scheduleUrl);
  },
};

/** Team pages need `schedule/` appended to reach the page with `contests`; already-schedule URLs (backfill's season-suffixed ones) pass through unchanged. */
function toScheduleUrl(teamSourceUrl: string): string {
  if (/\/schedule\/?$/.test(teamSourceUrl)) {
    return teamSourceUrl;
  }
  return `${teamSourceUrl.replace(/\/$/, "")}/schedule/`;
}

/**
 * Confirmed against real Belmont pages (tennis, rugby — Gate 4 real-run,
 * 2026-09-11): a team with literally no schedule ever entered on MaxPreps
 * gets served a different, older (non-Next.js) fallback page template
 * with this exact copy, not the modern app shell — so it has no
 * `__NEXT_DATA__` at all. That's a legitimate zero-games result, not a
 * parse failure to alert on. Matches on "have any schedule data" rather
 * than including "doesn't" — the real page HTML-entity-encodes the
 * apostrophe (`doesn&#39;t`), which a literal `doesn't` substring would
 * never match.
 */
const NO_SCHEDULE_DATA_MARKER = "have any schedule data";

export function parseMaxPrepsSchedule(
  html: string,
  scheduleUrl: string,
): ExternalGame[] {
  const nextData = extractNextData(html);
  if (!nextData) {
    if (html.includes(NO_SCHEDULE_DATA_MARKER)) {
      return [];
    }
    throw new Error(
      "MaxPreps page did not contain the expected __NEXT_DATA__ script tag — the page structure may have changed",
    );
  }
  const contests = nextData?.props?.pageProps?.contests;
  if (!Array.isArray(contests)) {
    throw new Error(
      "MaxPreps page's __NEXT_DATA__ had no pageProps.contests array — the page structure may have changed",
    );
  }

  const seasonStartYear = inferSeasonStartYear(scheduleUrl);
  const games: ExternalGame[] = [];
  for (const contest of contests) {
    const parsed = parseContest(contest, seasonStartYear);
    if (parsed) {
      games.push(parsed);
    }
    // A contest that doesn't match any known pattern (a rare state like a
    // cancellation) is silently skipped — FR-016 treats this the same as
    // any other per-item parse gap, not a whole-page failure.
  }
  return games;
}

interface MaxPrepsNextData {
  props?: { pageProps?: { contests?: unknown[] } };
}

function extractNextData(html: string): MaxPrepsNextData | null {
  const match = html.match(
    /<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/,
  );
  if (!match) {
    return null;
  }
  try {
    return JSON.parse(match[1]!);
  } catch {
    return null;
  }
}

/** `.../25-26/schedule/` → 2025. No season segment (the ongoing sync's current-team URL) → this school year's start (Aug-Jun convention). */
function inferSeasonStartYear(scheduleUrl: string): number {
  const seasonMatch = scheduleUrl.match(/\/(\d{2})-(\d{2})\/schedule\/?$/);
  if (seasonMatch) {
    return 2000 + Number(seasonMatch[1]);
  }
  const now = new Date();
  const month = now.getUTCMonth() + 1; // 1-12
  return month >= 7 ? now.getUTCFullYear() : now.getUTCFullYear() - 1;
}

function monthDayToIsoDate(
  month: number,
  day: number,
  seasonStartYear: number,
): string {
  const year = month >= 7 ? seasonStartYear : seasonStartYear + 1;
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

/** Recursively collects every string in a deeply nested array/object (the contest tuple's shape). */
function collectStrings(value: unknown, out: string[]): void {
  if (typeof value === "string") {
    out.push(value);
  } else if (Array.isArray(value)) {
    for (const item of value) {
      collectStrings(item, out);
    }
  } else if (value && typeof value === "object") {
    for (const item of Object.values(value)) {
      collectStrings(item, out);
    }
  }
}

// MaxPreps uses sport-appropriate terminology throughout — "match" for
// soccer/volleyball/tennis, "game" for field hockey/lacrosse/ice hockey/
// baseball/softball (confirmed against all of Belmont's real 25-26 pages,
// Gate 4 real-run, 2026-09-11: field hockey/lacrosse/ice hockey/baseball/
// softball all use "game" in both the URL path (`/game/...`, not
// `/match/...`) and every description sentence). Both are accepted
// everywhere a literal "match" appeared before.
const CONTEST_ID_PATTERN = /\/(?:match|game)\/[^"]*[?&]c=([0-9a-f-]{36})/i;

// "On 8/24, the Belmont varsity soccer team lost their away non-conference match against Merrimack Valley (Penacook, NH) by a score of 5-0."
// "On 9/3, the Melrose varsity field hockey team lost their away conference game against Belmont (MA) by a score of 9-0."
const COMPLETED_PATTERN =
  /^On (\d{1,2})\/(\d{1,2}), the (.+?) varsity .+? team (won|lost|tied) their (home|away) (?:conference|non-conference) (?:match|game) (?:against|@)\s*(.+?) by a score of (\d+)-(\d+)\.$/;

// "The Belmont varsity soccer team has an away conference match @  Arlington (MA) on Tuesday, September 15 @ 4:30p."
const SCHEDULED_PATTERN =
  /^The (.+?) varsity .+? team has an? (home|away) (?:conference|non-conference) (?:match|game) (?:against|@)\s*(.+?) on \w+, (\w+) (\d{1,2})(?: @ .+)?\.$/;

function parseContest(
  contest: unknown,
  seasonStartYear: number,
): ExternalGame | null {
  const strings: string[] = [];
  collectStrings(contest, strings);

  const contestUrl = strings.find((s) => CONTEST_ID_PATTERN.test(s));
  const contestId = contestUrl?.match(CONTEST_ID_PATTERN)?.[1];
  if (!contestId) {
    return null; // no stable id to dedup on — skip rather than invent one
  }
  const externalSourceId = `maxpreps-${contestId}`;

  for (const sentence of strings) {
    const completed = COMPLETED_PATTERN.exec(sentence);
    if (completed) {
      return buildCompletedGame(completed, seasonStartYear, externalSourceId);
    }
    const scheduled = SCHEDULED_PATTERN.exec(sentence);
    if (scheduled) {
      return buildScheduledGame(scheduled, seasonStartYear, externalSourceId);
    }
  }
  // "No result has been reported..." (or any other unrecognized phrasing)
  // — no score, no confirmed date detail worth acting on. Skip (FR-016).
  return null;
}

function isBelmont(teamName: string): boolean {
  return teamName.trim().toLowerCase() === schoolConfig.name.toLowerCase();
}

function buildCompletedGame(
  match: RegExpExecArray,
  seasonStartYear: number,
  externalSourceId: string,
): ExternalGame {
  const [
    ,
    monthStr,
    dayStr,
    subject,
    result,
    subjectHomeAway,
    opponentRaw,
    score1Str,
    score2Str,
  ] = match as unknown as [
    string,
    string,
    string,
    string,
    string,
    string,
    string,
    string,
    string,
  ];
  const date = monthDayToIsoDate(
    Number(monthStr),
    Number(dayStr),
    seasonStartYear,
  );
  const score1 = Number(score1Str);
  const score2 = Number(score2Str);
  // "by a score of A-B": A is always the WINNER's score, B the loser's,
  // regardless of which side is the sentence's subject (verified against
  // real Belmont results, Phase 9 2026-09-10) — a tie makes the order
  // irrelevant since A === B.
  const subjectScore =
    result === "won" ? score1 : result === "lost" ? score2 : score1;
  const otherScore =
    result === "won" ? score2 : result === "lost" ? score1 : score2;

  const subjectIsBelmont = isBelmont(subject);
  return {
    externalSourceId,
    date,
    opponent: subjectIsBelmont ? opponentRaw.trim() : subject.trim(),
    homeAway: subjectIsBelmont
      ? (subjectHomeAway as "home" | "away")
      : invertHomeAway(subjectHomeAway as "home" | "away"),
    teamScore: subjectIsBelmont ? subjectScore : otherScore,
    opponentScore: subjectIsBelmont ? otherScore : subjectScore,
  };
}

function buildScheduledGame(
  match: RegExpExecArray,
  seasonStartYear: number,
  externalSourceId: string,
): ExternalGame {
  const [, subject, subjectHomeAway, opponentRaw, monthName, dayStr] =
    match as unknown as [string, string, string, string, string, string];
  const month = MONTH_NUMBER[monthName.toLowerCase()];
  if (!month) {
    // Shouldn't happen given the regex's \w+ capture, but a malformed
    // month name means we can't build a real date — skip rather than guess.
    throw new Error(
      `Unrecognized month name in MaxPreps schedule: ${monthName}`,
    );
  }
  const date = monthDayToIsoDate(month, Number(dayStr), seasonStartYear);
  const subjectIsBelmont = isBelmont(subject);
  return {
    externalSourceId,
    date,
    opponent: subjectIsBelmont ? opponentRaw.trim() : subject.trim(),
    homeAway: subjectIsBelmont
      ? (subjectHomeAway as "home" | "away")
      : invertHomeAway(subjectHomeAway as "home" | "away"),
    // No score yet — this contest hasn't been played.
  };
}

function invertHomeAway(value: "home" | "away"): "home" | "away" {
  return value === "home" ? "away" : "home";
}
