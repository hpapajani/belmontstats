import {
  schoolConfig,
  type Gender,
  type SportName,
} from "@/config/school.config";
import { politeFetch } from "./polite-fetch";
import type { ExternalStatResult, ExternalStatSource } from "./types";

/**
 * LEGAL AUDIT T1.9/T1.10 (finding F7), tested 2026-12-06: MileSplit's
 * robots.txt contains `Disallow: /api/` for every bot except Google and Bing.
 * Steps 1 and 3 below call `/api/v1/...`, so `politeFetch` now refuses them
 * (RobotsDisallowedError) and this scraper CANNOT run. It is switched off in
 * vercel.json. Do NOT work around this by disguising the bot: wait for the
 * athletic director's answer to Q. 11 (a direct data export) instead.
 * Requests no longer send the fake `X-Requested-With` header either.
 */

/** FR-048: fixed, conservative delay between requests — MileSplit's per-meet enumeration means many more requests per team than MaxPreps/SwimCloud (research.md #2). */
const REQUEST_DELAY_MS = 1500;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** MileSplit's own season-filter values (config/school.config.ts's SportName → MileSplit's vocabulary). */
const SEASON_PARAM: Partial<Record<SportName, "cc" | "indoor" | "outdoor">> = {
  cross_country: "cc",
  track: "indoor",
  outdoor_track: "outdoor",
};

/**
 * MileSplit's own single-letter gender code (each performance row's
 * `gender` field). A meet's result files are grouped by division/level
 * (e.g. "Varsity Boys", "JV Girls"), not strictly by gender, and a dual
 * meet's boys and girls races both post to the same meet — without this
 * filter, a "boys" fetch silently pulled in every girls result at the
 * same meet too (found at Gate 4's real backfill run, 2026-09-14: 0 of
 * ~5,000 name-match attempts succeeded partly because boys/girls results
 * were merged together before ever reaching the roster-match step).
 */
const MILESPLIT_GENDER: Record<Gender, "M" | "F"> = {
  boys: "M",
  girls: "F",
};

/**
 * The full field list MileSplit's own frontend requests (found in
 * `loadResultsNew.js`) — omitting `fields` from the request returns a
 * reduced row shape missing `eventName`/`mark`, so this is required, not
 * an optimization.
 */
const PERFORMANCE_FIELDS = [
  "id",
  "meetId",
  "meetName",
  "teamId",
  "videoId",
  "teamName",
  "athleteId",
  "firstName",
  "lastName",
  "gender",
  "genderName",
  "levelId",
  "levelName",
  "divisionId",
  "divisionName",
  "meetResultsId",
  "meetResultsDivisionId",
  "resultsDivisionId",
  "ageGroupId",
  "ageGroupName",
  "gradYear",
  "eventName",
  "eventCode",
  "eventDistance",
  "eventGenreOrder",
  "round",
  "roundName",
  "heat",
  "units",
  "mark",
  "place",
  "windReading",
  "profileUrl",
  "teamProfileUrl",
  "performanceVideoId",
  "teamLogo",
  "statusCode",
].join(",");

/**
 * MileSplit's team page (`config/school.config.ts` `mileSplitTeamUrl`) is
 * a genuinely client-rendered shell — unlike MaxPreps, there is no
 * embedded JSON on the page itself. The actual data lives behind a real,
 * cleanly-labeled JSON API the page's own JS calls (found by reading
 * `js.sp.milesplit.com/ms18/teams/index.js` and
 * `drivefaze/meets/loadResultsNew.js`, Phase 10, 2026-09-10):
 *
 *   1. `GET /api/v1/teams/{teamId}/schedules?season={cc|indoor|outdoor}&year={YYYY}`
 *      → every meet the team's schedule lists for that season/year, each
 *      flagged `hasResults`.
 *   2. For each meet with results: `GET /meets/{meetId}/results` (HTML) —
 *      unlike the team schedule, meet results have no equivalent JSON
 *      list endpoint found; the set of result "files" (one per division/
 *      level, e.g. "Varsity Boys", "JV Girls") is embedded as an inline
 *      `meetResultFiles = [...]` array in this page's markup.
 *   3. For each file: `GET /api/v1/meets/{meetId}/performances?resultsId={fileId}&fields=...`
 *      → every athlete's result in that file, across every event, labeled
 *      with `eventName`/`mark`/`units`/`place`/`teamName`.
 *
 * Confirmed matches research.md #2's expectation: enumerating every meet
 * a team attended means dozens of requests per team per season, not one
 * URL — this module pauses `REQUEST_DELAY_MS` between every one of them
 * (FR-048), not just between teams (unlike the once-per-team pacing
 * `run-sync.ts` already does at its own level).
 */
export const mileSplitSource: ExternalStatSource = {
  async fetchResults({ sport, gender, teamSourceUrl }) {
    const seasonParam = SEASON_PARAM[sport];
    if (!seasonParam) {
      throw new Error(`MileSplit does not cover sport "${sport}"`);
    }
    const genderCode = MILESPLIT_GENDER[gender];
    const { teamId, year } = parseTeamSourceUrl(teamSourceUrl);

    const scheduleJson = await fetchJson(
      `https://ma.milesplit.com/api/v1/teams/${teamId}/schedules?season=${seasonParam}&year=${year}`,
    );
    const meets = parseScheduleResponse(scheduleJson);

    const byDate = new Map<string, ExternalStatResult>();
    for (const meet of meets) {
      if (!meet.hasResults) {
        continue; // FR-016: nothing to fetch for a meet with no posted results
      }
      await sleep(REQUEST_DELAY_MS);
      let files;
      try {
        const resultsHtml = await fetchText(
          `https://ma.milesplit.com/meets/${meet.meetId}/results`,
        );
        files = parseMeetResultFiles(resultsHtml);
      } catch {
        continue; // FR-016: one unparseable meet doesn't stop the rest
      }

      for (const file of files) {
        await sleep(REQUEST_DELAY_MS);
        let perfJson;
        try {
          perfJson = await fetchJson(
            `https://ma.milesplit.com/api/v1/meets/${meet.meetId}/performances?resultsId=${file.id}&isMeetPro=0&fields=${PERFORMANCE_FIELDS}`,
          );
        } catch {
          continue; // FR-016
        }
        mergePerformances(perfJson, meet.date, meet.name, genderCode, byDate);
      }
    }
    return [...byDate.values()];
  },
};

async function fetchJson(url: string): Promise<unknown> {
  const response = await politeFetch(url);
  if (!response.ok) {
    throw new Error(
      `MileSplit request failed: ${response.status} ${response.statusText}`,
    );
  }
  return response.json();
}

async function fetchText(url: string): Promise<string> {
  const response = await politeFetch(url);
  if (!response.ok) {
    throw new Error(
      `MileSplit request failed: ${response.status} ${response.statusText}`,
    );
  }
  return response.text();
}

/** `.../teams/19194-belmont-high-school` (optionally `?year=2025` for the backfill; omitted means "infer from today", same trick as maxpreps-source.ts). */
export function parseTeamSourceUrl(teamSourceUrl: string): {
  teamId: string;
  year: number;
} {
  const idMatch = teamSourceUrl.match(/\/teams\/(\d+)/);
  if (!idMatch) {
    throw new Error(
      `Could not find a team id in MileSplit URL: ${teamSourceUrl}`,
    );
  }
  const url = new URL(teamSourceUrl);
  const yearParam = url.searchParams.get("year");
  if (yearParam) {
    return { teamId: idMatch[1]!, year: Number(yearParam) };
  }
  const now = new Date();
  const month = now.getUTCMonth() + 1;
  const year = month >= 7 ? now.getUTCFullYear() : now.getUTCFullYear() - 1;
  return { teamId: idMatch[1]!, year };
}

export interface ScheduleMeet {
  meetId: string;
  hasResults: boolean;
  /** ISO date, built from the monthGroup's own `seasonYear` + the item's `dateScheduled` (MM/DD) — see the module comment on why this can't come from the performances response instead. */
  date: string;
  name: string;
}

interface ScheduleResponseShape {
  data?: {
    monthGroups?: {
      seasonYear?: string | number;
      items?: {
        meetId?: string | number;
        hasResults?: boolean;
        dateScheduled?: string;
        name?: string;
      }[];
    }[];
  };
}

export function parseScheduleResponse(json: unknown): ScheduleMeet[] {
  const monthGroups = (json as ScheduleResponseShape)?.data?.monthGroups;
  if (!Array.isArray(monthGroups)) {
    throw new Error(
      "MileSplit schedule response had no data.monthGroups array — the API shape may have changed",
    );
  }
  const meets: ScheduleMeet[] = [];
  for (const group of monthGroups) {
    const seasonYear = group.seasonYear;
    for (const item of group.items ?? []) {
      const [month, day] = String(item.dateScheduled ?? "").split("/");
      if (!seasonYear || !month || !day) {
        continue; // FR-016: an item with no usable date is skipped, not guessed at
      }
      meets.push({
        meetId: String(item.meetId),
        hasResults: Boolean(item.hasResults),
        date: `${seasonYear}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`,
        name: item.name ?? "Meet",
      });
    }
  }
  return meets;
}

export interface MeetResultFile {
  id: number;
  name: string;
}

export function parseMeetResultFiles(html: string): MeetResultFile[] {
  const match = html.match(/meetResultFiles\s*=\s*(\[[\s\S]*?\]);/);
  if (!match) {
    return []; // a meet page that doesn't match the expected shape — FR-016 skip, not a crash
  }
  try {
    return JSON.parse(match[1]!);
  } catch {
    return [];
  }
}

interface PerformanceRow {
  eventName?: string;
  mark?: string;
  units?: string | number;
  place?: string | number;
  teamName?: string;
  firstName?: string;
  lastName?: string;
  gender?: string;
}

/** "6-4" / "21-6.75" (feet-inches) → distance; "6.60" / "1:27.93" (seconds/minutes:seconds) → time. Data-driven, not an event-name allowlist, since MileSplit's own `mark` formatting already encodes which kind of result this is. */
function parsePerformanceRow(row: PerformanceRow): {
  eventName: string;
  resultValue: number;
  resultType: "time" | "distance";
  place?: number;
} | null {
  const eventName = row.eventName;
  const mark = row.mark;
  const units = Number(row.units);
  if (!eventName || typeof mark !== "string" || !Number.isFinite(units)) {
    return null;
  }
  const isDistance = mark.includes("-");
  const resultValue = isDistance
    ? units / 1000 / 12 // inches*1000 → decimal feet (no existing app-wide unit convention to match — see lib/scraper/milesplit-source.ts's module comment)
    : units / 1000; // milliseconds → decimal seconds, matches the existing swimming/crossCountry timeSeconds convention
  const place = Number.parseInt(String(row.place), 10);
  return {
    eventName,
    resultValue,
    resultType: isDistance ? "distance" : "time",
    place: Number.isFinite(place) ? place : undefined,
  };
}

/**
 * Merges one file's rows (already scoped to one meet) into the running
 * per-meet-date map, filtering to Belmont's own athletes of the
 * requested gender only.
 *
 * `date`/`opponent` come from the schedule response (`ScheduleMeet`), not
 * from this response's own `_embedded.meet` — confirmed against real
 * Belmont data (Phase 10, 2026-09-10) that requesting the full
 * `PERFORMANCE_FIELDS` list (required to get `eventName`/`mark` at all)
 * has the side effect of stripping `_embedded.meet` down to just
 * `id`/`profileUrl`, with no date or name left to read.
 *
 * `genderCode` filters to just "M" or "F" — a meet's result files are
 * grouped by division/level, not strictly by gender (a dual meet posts
 * both team's, and both genders', races under the same meet), so without
 * this a "boys" fetch would also pull in every girls result at the same
 * meet (Gate 4 real-run finding, 2026-09-14).
 */
export function mergePerformances(
  perfJson: unknown,
  date: string,
  opponent: string,
  genderCode: "M" | "F",
  byDate: Map<string, ExternalStatResult>,
): void {
  const rows = (perfJson as { data?: PerformanceRow[] })?.data;
  if (!Array.isArray(rows)) {
    return; // FR-016: an unrecognized response shape is skipped, not guessed at
  }

  for (const row of rows) {
    if (row.teamName !== schoolConfig.fullName) {
      continue; // every other team's athletes at this meet
    }
    if (row.gender !== genderCode) {
      continue; // the other gender's race, posted to the same meet
    }
    const parsed = parsePerformanceRow(row);
    if (!parsed) {
      continue;
    }
    const athleteName = `${row.firstName} ${row.lastName}`.trim();
    let result = byDate.get(date);
    if (!result) {
      result = { date, opponent, athleteResults: [] };
      byDate.set(date, result);
    }
    result.athleteResults.push({
      athleteName,
      eventName: parsed.eventName,
      resultValue: parsed.resultValue,
      resultType: parsed.resultType,
      place: parsed.place,
    });
  }
}
