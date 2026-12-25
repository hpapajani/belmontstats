import { eq } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { athlete, rosterEntry, team } from "@/schema";
import { searchAthletesAndGames } from "@/lib/db/search";
import { getAthleteSeasonRollup } from "@/lib/rollup";
import { getTeamSchedule as fetchTeamSchedule } from "@/lib/db/public-reads";
import { formatSportLabel, formatStatusLabel } from "@/lib/game/labels";
import type { AthleteSeasonRollup } from "@/lib/rollup";
import type { TeamScheduleData } from "@/lib/db/public-reads";
import type { Gender, SportName } from "@/config/school.config";

export interface ToolDefinition {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
}

export const toolDefinitions: ToolDefinition[] = [
  {
    name: "getAthleteStats",
    description:
      "Look up season statistics for one or more athletes by name. Returns every matching athlete's full stat rollup — if the name is ambiguous (multiple real people share it), all matches are returned so you can disambiguate from the question's context.",
    parameters: {
      type: "object",
      properties: { name: { type: "string", description: "The athlete's name, as mentioned in the question." } },
      required: ["name"],
    },
  },
  {
    name: "getTeamSchedule",
    description:
      "Look up a team's schedule and record by sport/gender name (e.g. 'girls soccer', 'boys cross country').",
    parameters: {
      type: "object",
      properties: { name: { type: "string", description: "The team's sport and gender, as mentioned in the question." } },
      required: ["name"],
    },
  },
  {
    name: "findMultiSportAthletes",
    description:
      "Find athletes who participate in multiple varsity sports (for example 'Who plays for both the soccer and track team?' or 'Which athletes play more than one sport?'). Optionally filter by an array of sport keywords like ['soccer', 'track'].",
    parameters: {
      type: "object",
      properties: {
        sports: {
          type: "array",
          items: { type: "string" },
          description:
            "Optional list of sport keywords to intersect (e.g. ['soccer', 'track']). Omit to list all multi-sport athletes.",
        },
      },
    },
  },
  {
    name: "compareAthletes",
    description:
      "Compare two or more athletes across their respective sports, or analyze a single multi-sport athlete across all sports they play (e.g. 'What sport is this person better at?' or 'Who is better in their sport, X or Z?'). Returns per-sport totals, per-game rates, personal bests, and team context in a single call.",
    parameters: {
      type: "object",
      properties: {
        names: {
          type: "array",
          items: { type: "string" },
          description:
            "List of 1 or more athlete names to compare (pass 1 name to compare that athlete across all their sports, or 2+ names to compare different athletes).",
        },
      },
      required: ["names"],
    },
  },
];

/**
 * Both tools resolve `name` via the same structured lookup
 * (searchAthletesAndGames) that powers instant suggestions — no
 * separate lookup mechanism, no preloaded name list (research.md #1,
 * #3 supersession note).
 */
export async function getAthleteStats(
  name: string,
): Promise<AthleteSeasonRollup[]> {
  const matches = await searchAthletesAndGames(name);
  const athleteIds = matches.filter((m) => m.kind === "athlete").map((m) => m.id);
  const rollups = await Promise.all(
    athleteIds.map((id) => getAthleteSeasonRollup(id)),
  );
  return rollups.filter((r): r is AthleteSeasonRollup => r !== null);
}

export async function getTeamSchedule(
  name: string,
): Promise<TeamScheduleData[]> {
  const matches = await searchAthletesAndGames(name);
  const teamIds = matches.filter((m) => m.kind === "team").map((m) => m.id);
  const schedules = await Promise.all(teamIds.map((id) => fetchTeamSchedule(id)));
  return schedules.filter((s): s is TeamScheduleData => s !== null);
}

export interface MultiSportAthleteResult {
  athleteId: string;
  name: string;
  grade: number | null;
  url: string;
  sports: string[];
}

export async function findMultiSportAthletes(
  sportsFilter?: string[],
): Promise<MultiSportAthleteResult[]> {
  const rows = await db
    .select({
      athleteId: athlete.id,
      firstName: athlete.firstName,
      lastName: athlete.lastName,
      grade: athlete.grade,
      sport: team.sport,
      gender: team.gender,
    })
    .from(rosterEntry)
    .innerJoin(athlete, eq(rosterEntry.athleteId, athlete.id))
    .innerJoin(team, eq(rosterEntry.teamId, team.id))
    .where(eq(athlete.isHidden, false)); // hidden athletes are never listed (T1.5)

  const byAthlete = new Map<
    string,
    {
      athleteId: string;
      name: string;
      grade: number | null;
      sportsSet: Set<string>;
      rawSports: Set<string>;
    }
  >();

  for (const r of rows) {
    const existing = byAthlete.get(r.athleteId) ?? {
      athleteId: r.athleteId,
      name: `${r.firstName} ${r.lastName}`,
      grade: r.grade,
      sportsSet: new Set<string>(),
      rawSports: new Set<string>(),
    };
    const label = formatSportLabel(r.sport as SportName, r.gender as Gender);
    existing.sportsSet.add(label);
    existing.rawSports.add(`${r.sport} ${label.toLowerCase()}`);
    byAthlete.set(r.athleteId, existing);
  }

  const normalizedFilters = (sportsFilter ?? [])
    .map((s) => s.trim().toLowerCase())
    .filter((s) => s.length > 0);

  const results: MultiSportAthleteResult[] = [];
  for (const entry of byAthlete.values()) {
    if (entry.sportsSet.size < 2 && normalizedFilters.length < 2) {
      continue;
    }
    const combinedRaw = Array.from(entry.rawSports).join(" ");
    const matchesAllFilters =
      normalizedFilters.length === 0 ||
      normalizedFilters.every((f) => combinedRaw.includes(f));

    if (matchesAllFilters && entry.sportsSet.size >= 2) {
      results.push({
        athleteId: entry.athleteId,
        name: entry.name,
        grade: entry.grade,
        url: `/athlete/${entry.athleteId}`,
        sports: Array.from(entry.sportsSet),
      });
    }
  }

  return results.slice(0, 25);
}

export async function compareAthletes(names: string[]) {
  const uniqueNames = Array.from(
    new Set(names.map((n) => n.trim()).filter((n) => n.length > 0)),
  );
  const perNameRollups = await Promise.all(
    uniqueNames.map((n) => getAthleteStats(n)),
  );
  const flatRollups = perNameRollups.flat();

  return flatRollups.map((r) => ({
    athleteId: r.athleteId,
    name: `${r.firstName} ${r.lastName}`,
    url: `/athlete/${r.athleteId}`,
    sportsCount: r.teams.length,
    sports: r.teams.map((t) => {
      const perGameRates: Record<string, number> = {};
      if (t.summary.kind === "totals" && t.gamesPlayed > 0) {
        for (const [k, v] of Object.entries(t.summary.totals)) {
          if (typeof v === "number") {
            perGameRates[`${k}PerGame`] = Number((v / t.gamesPlayed).toFixed(2));
          }
        }
      }
      return {
        sport: formatSportLabel(t.sport, t.gender),
        gamesPlayed: t.gamesPlayed,
        gamesRecorded: t.gamesRecorded,
        participationRate:
          t.gamesRecorded > 0
            ? Number((t.gamesPlayed / t.gamesRecorded).toFixed(2))
            : 0,
        summary: t.summary,
        perGameRates,
      };
    }),
  }));
}

/** Dispatches a tool call by name to its handler, for the Gemini round-trip loop in gemini.ts. */
export async function executeTool(
  name: string,
  args: Record<string, unknown>,
): Promise<unknown> {
  const query = typeof args.name === "string" ? args.name : "";
  if (name === "getAthleteStats") {
    const rollups = await getAthleteStats(query);
    return rollups.map((r) => ({
      athleteId: r.athleteId,
      url: `/athlete/${r.athleteId}`,
      firstName: r.firstName,
      lastName: r.lastName,
      teams: r.teams.map((t) => ({
        sport: formatSportLabel(t.sport, t.gender),
        gamesPlayed: t.gamesPlayed,
        gamesRecorded: t.gamesRecorded,
        summary: t.summary,
      })),
    }));
  }
  if (name === "getTeamSchedule") {
    const schedules = await getTeamSchedule(query);
    return schedules.map((s) => ({
      teamId: s.teamId,
      url: `/team/${s.teamId}`,
      team: formatSportLabel(s.sport, s.gender),
      roster: s.roster.map((r) => `${r.firstName} ${r.lastName}`),
      games: s.games.map((g) => ({
        gameId: g.gameId,
        url: `/box-score/${g.gameId}`,
        opponent: g.opponent,
        date: g.date,
        homeAway: g.homeAway,
        status: formatStatusLabel(g.status),
        teamScore: g.teamScore,
        opponentScore: g.opponentScore,
      })),
    }));
  }
  if (name === "findMultiSportAthletes") {
    const sports = Array.isArray(args.sports)
      ? args.sports.filter((s): s is string => typeof s === "string")
      : undefined;
    return await findMultiSportAthletes(sports);
  }
  if (name === "compareAthletes") {
    const names = Array.isArray(args.names)
      ? args.names.filter((s): s is string => typeof s === "string")
      : typeof args.name === "string"
        ? [args.name]
        : [];
    return await compareAthletes(names);
  }
  return { error: `Unknown tool: ${name}` };
}
