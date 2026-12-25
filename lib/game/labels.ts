import {
  schoolConfig,
  type Gender,
  type SportName,
} from "@/config/school.config";
import type { GameStatus } from "./effective-status";
import { formatFeetInches } from "./marks";

const SPORT_LABELS: Record<SportName, string> = {
  soccer: "Soccer",
  field_hockey: "Field Hockey",
  lacrosse: "Lacrosse",
  ice_hockey: "Ice Hockey",
  volleyball: "Volleyball",
  baseball: "Baseball",
  softball: "Softball",
  cross_country: "Cross Country",
  track: "Indoor Track",
  outdoor_track: "Outdoor Track",
  tennis: "Tennis",
  rugby: "Rugby",
  basketball: "Basketball",
};

const GENDER_LABELS: Record<Gender, string> = {
  boys: "Boys",
  girls: "Girls",
};

export function formatSportLabel(sport: SportName, gender: Gender): string {
  return `${GENDER_LABELS[gender]} ${SPORT_LABELS[sport]}`;
}

/** Gender-free sport name — for contexts (e.g. the Alumni page) that group boys/girls together under one sport heading. */
export function formatSportName(sport: SportName): string {
  return SPORT_LABELS[sport];
}

export function formatGenderLabel(gender: Gender): string {
  return GENDER_LABELS[gender];
}

/** SC-002: every played game shows a distinct, unambiguous state. */
const STATUS_LABELS: Record<GameStatus, string> = {
  scheduled: "Not played yet",
  // Plain-language words from the admin overhaul glossary (plan section 7.8).
  awaiting_stats: "Needs stats",
  stats_submitted: "Stats in",
  corrected: "Stats in (corrected)",
  final_score_only: "Score only", // NEW, FR-018
  no_data_available: "No results yet", // NEW, FR-034
  stats_synced: "Imported", // NEW, FR-036
};

export function formatStatusLabel(status: GameStatus): string {
  return STATUS_LABELS[status];
}

const IN_STATE_SUFFIX = new RegExp(`\\s*\\(${schoolConfig.homeState}\\)$`, "i");

/**
 * FR-008 (003-v3-roadmap/design-overhaul): MaxPreps-sourced opponent
 * names carry a state suffix (e.g. "Weston (MA)") — redundant for the
 * home school's own visitors. Suppresses only the home state's suffix;
 * genuine out-of-state opponents keep theirs. Used everywhere an
 * opponent name renders, so the same game reads consistently across the
 * whole site (team page, box score, search, the 3 new pages).
 */
export function formatOpponentName(rawName: string): string {
  return rawName.replace(IN_STATE_SUFFIX, "");
}

const SECONDS_PER_HOUR = 3600;

/**
 * FR-010 (003-v3-roadmap/design-overhaul): time-type results (XC/track)
 * are stored as raw seconds with no formatter anywhere in the codebase
 * today — renders as mm:ss.cc, extending to h:mm:ss.cc only if needed.
 * Times under a minute drop the leading "0:" (a sprint reads "11.02", not "0:11.02").
 */
export function formatDuration(totalSeconds: number): string {
  const hours = Math.floor(totalSeconds / SECONDS_PER_HOUR);
  const remaining = totalSeconds - hours * SECONDS_PER_HOUR;
  const minutes = Math.floor(remaining / 60);
  const seconds = remaining - minutes * 60;
  const secondsStr = seconds.toFixed(2).padStart(5, "0");

  if (hours > 0) {
    return `${hours}:${String(minutes).padStart(2, "0")}:${secondsStr}`;
  }
  if (minutes === 0) {
    return seconds.toFixed(2); // under a minute: seconds only
  }
  return `${minutes}:${secondsStr}`;
}

/**
 * Formats track & field distance marks as feet and inches, e.g. 21'6.75".
 * Input is decimal feet (how the database stores it).
 */
export function formatDistance(feet: number): string {
  return formatFeetInches(feet);
}

/**
 * Formats a track & field stat value based on result type:
 * - "time": formatted as mm:ss.cc (or h:mm:ss.cc) via formatDuration
 * - "distance" or undefined: formatted as feet'inches" via formatDistance
 */
export function formatStatValue(
  value: number,
  resultType?: "time" | "distance",
): string {
  if (resultType === "time") {
    return formatDuration(value);
  }
  return formatDistance(value);
}

export interface TeamRecord {
  wins: number;
  losses: number;
  ties: number;
}

/**
 * Computes W-L-T record across games that have both scores recorded,
 * matching `getTeamSeasonHistory` in `lib/db/public-reads.ts`.
 */
export function computeTeamRecord(
  games: readonly { teamScore: number | null; opponentScore: number | null }[],
): TeamRecord {
  let wins = 0;
  let losses = 0;
  let ties = 0;
  for (const g of games) {
    if (g.teamScore === null || g.opponentScore === null) {
      continue;
    }
    if (g.teamScore > g.opponentScore) wins++;
    else if (g.teamScore < g.opponentScore) losses++;
    else ties++;
  }
  return { wins, losses, ties };
}

/** Formats a team's record as "W-L" or "W-L-T" when ties > 0. */
export function formatTeamRecord(record: TeamRecord): string {
  return record.ties > 0
    ? `${record.wins}-${record.losses}-${record.ties}`
    : `${record.wins}-${record.losses}`;
}

/**
 * Gender badge color classes per docs/v1/v1-design.md:
 * - boys: blue (#3b82f6 on #eff6ff)
 * - girls: pink (#ec4899 on #fdf2f8)
 */
export function getGenderBadgeClasses(gender: Gender): string {
  return gender === "girls"
    ? "bg-[#fdf2f8] text-[#ec4899] ring-1 ring-[#ec4899]/25"
    : "bg-[#eff6ff] text-[#3b82f6] ring-1 ring-[#3b82f6]/25";
}

/**
 * Determines the active athletic season for a given date:
 * - Fall: August 1 through November 30 (ends December 1 when Winter starts)
 * - Winter: December 1 through March 24 (ends March 25 when Spring starts)
 * - Spring: March 25 through July 31 (ends August 1 when Fall starts)
 */
export function getActiveSeasonForDate(
  now: Date = new Date(),
): "fall" | "winter" | "spring" {
  const month = now.getMonth() + 1; // 1-12
  const day = now.getDate(); // 1-31

  if (month >= 8 && month <= 11) {
    return "fall";
  }
  if (month === 12 || month === 1 || month === 2 || (month === 3 && day < 25)) {
    return "winter";
  }
  return "spring";
}
