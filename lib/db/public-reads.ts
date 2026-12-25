import { and, asc, desc, eq, inArray, isNull } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { athlete, game, rosterEntry, season, team } from "@/schema";
import { getCurrentTeamIds } from "@/lib/db/current-teams";
import {
  getEffectiveGameStatus,
  type GameStatus,
} from "@/lib/game/effective-status";
import type { Gender, SportName } from "@/config/school.config";

export interface TodayGame {
  gameId: string;
  teamId: string;
  sport: SportName;
  gender: Gender;
  opponent: string;
  homeAway: "home" | "away";
  status: GameStatus;
}

/** Home page: today's games across every team. */
export async function getTodaysGames(): Promise<TodayGame[]> {
  const today = new Date().toISOString().slice(0, 10);
  const rows = await db
    .select({
      gameId: game.id,
      teamId: team.id,
      sport: team.sport,
      gender: team.gender,
      opponent: game.opponent,
      homeAway: game.homeAway,
      gameStatus: game.gameStatus,
      date: game.date,
    })
    .from(game)
    .innerJoin(team, eq(game.teamId, team.id))
    .where(and(eq(game.date, today), isNull(game.deletedAt)));

  return rows.map((r) => ({
    gameId: r.gameId,
    teamId: r.teamId,
    sport: r.sport as SportName,
    gender: r.gender,
    opponent: r.opponent,
    homeAway: r.homeAway,
    status: getEffectiveGameStatus(r.gameStatus, r.date, r.sport as SportName),
  }));
}

export type SeasonType = "fall" | "winter" | "spring";

export interface TeamListing {
  teamId: string;
  sport: SportName;
  gender: Gender;
  seasonType: SeasonType;
  seasonLabel: string;
}

/**
 * Teams index page: the current team for every sport/gender, grouped under
 * its season heading (FR-001, User Story 1's own Independent Test) — every
 * team page is also reachable from here without knowing its URL. Scoped to
 * `getCurrentTeamIds()` — a sport/gender with Team rows in more than one
 * Season (every one of them, once a school year rolls over) would
 * otherwise list twice.
 */
export async function getAllTeams(): Promise<TeamListing[]> {
  const currentTeamIds = await getCurrentTeamIds();
  if (currentTeamIds.size === 0) {
    return [];
  }
  const rows = await db
    .select({
      teamId: team.id,
      sport: team.sport,
      gender: team.gender,
      seasonType: season.seasonType,
      seasonLabel: season.label,
      seasonStart: season.startDate,
    })
    .from(team)
    .innerJoin(season, eq(team.seasonId, season.id))
    .where(inArray(team.id, [...currentTeamIds]))
    .orderBy(asc(season.startDate), team.sport, team.gender);

  return rows.map((r) => ({
    teamId: r.teamId,
    sport: r.sport as SportName,
    gender: r.gender,
    seasonType: r.seasonType,
    seasonLabel: r.seasonLabel,
  }));
}

export interface TeamScheduleGame {
  gameId: string;
  opponent: string;
  date: string;
  homeAway: "home" | "away";
  status: GameStatus;
  teamScore: number | null;
  opponentScore: number | null;
}

export interface TeamScheduleData {
  teamId: string;
  sport: SportName;
  gender: Gender;
  games: TeamScheduleGame[];
  roster: {
    id: string;
    firstName: string;
    lastName: string;
    jerseyNumber: number | null;
  }[];
}

export interface TeamSeasonSummary {
  teamId: string;
  seasonLabel: string;
  seasonType: SeasonType;
  wins: number;
  losses: number;
  ties: number;
}

/**
 * 003-v3-roadmap/design-overhaul: cross-season query — `Team` rows are
 * partitioned per season by design (`schema/team.ts`'s
 * `unique(sport, gender, seasonId)`), so a new season means new `Team`
 * rows and no existing query grouped them across years. Serves both the
 * team page's season dropdown (options list) and the Program History
 * page (full per-season record). Ordered most-recent-season-first.
 */
export async function getTeamSeasonHistory(
  sport: SportName,
  gender: Gender,
): Promise<TeamSeasonSummary[]> {
  const rows = await db
    .select({
      teamId: team.id,
      seasonLabel: season.label,
      seasonType: season.seasonType,
      seasonStart: season.startDate,
    })
    .from(team)
    .innerJoin(season, eq(team.seasonId, season.id))
    .where(and(eq(team.sport, sport), eq(team.gender, gender)))
    .orderBy(desc(season.startDate));

  const summaries: TeamSeasonSummary[] = [];
  for (const row of rows) {
    const gameRows = await db
      .select({ teamScore: game.teamScore, opponentScore: game.opponentScore })
      .from(game)
      .where(and(eq(game.teamId, row.teamId), isNull(game.deletedAt)));
    let wins = 0;
    let losses = 0;
    let ties = 0;
    for (const g of gameRows) {
      if (g.teamScore === null || g.opponentScore === null) {
        continue;
      }
      if (g.teamScore > g.opponentScore) wins++;
      else if (g.teamScore < g.opponentScore) losses++;
      else ties++;
    }
    summaries.push({
      teamId: row.teamId,
      seasonLabel: row.seasonLabel,
      seasonType: row.seasonType,
      wins,
      losses,
      ties,
    });
  }
  return summaries;
}

/** Team page: FR-001 schedule + roster, empty-state-friendly (Acceptance Scenario 4). */
export async function getTeamSchedule(
  teamId: string,
): Promise<TeamScheduleData | null> {
  const teamRows = await db
    .select()
    .from(team)
    .where(eq(team.id, teamId))
    .limit(1);
  const teamRow = teamRows[0];
  if (!teamRow) {
    return null;
  }

  const gameRows = await db
    .select()
    .from(game)
    .where(and(eq(game.teamId, teamId), isNull(game.deletedAt)))
    .orderBy(game.date);
  const roster = await db
    .select({
      id: athlete.id,
      firstName: athlete.firstName,
      lastName: athlete.lastName,
      // 003-v3-roadmap/design-overhaul research.md #3: this select was
      // missing jerseyNumber entirely, even though the column exists and
      // the admin roster screen already uses it.
      jerseyNumber: rosterEntry.jerseyNumber,
    })
    .from(rosterEntry)
    .innerJoin(athlete, eq(rosterEntry.athleteId, athlete.id))
    .where(and(eq(rosterEntry.teamId, teamId), eq(athlete.isHidden, false))); // hidden athletes are not listed (T1.5)

  return {
    teamId,
    sport: teamRow.sport as SportName,
    gender: teamRow.gender,
    games: gameRows.map((g) => ({
      gameId: g.id,
      opponent: g.opponent,
      date: g.date,
      homeAway: g.homeAway,
      status: getEffectiveGameStatus(
        g.gameStatus,
        g.date,
        teamRow.sport as SportName,
      ),
      teamScore: g.teamScore,
      opponentScore: g.opponentScore,
    })),
    roster,
  };
}
