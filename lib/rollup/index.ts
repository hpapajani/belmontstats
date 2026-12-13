import { and, eq, isNull } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { athlete, game, rosterEntry, team } from "@/schema";
import { gameStatCrossCountry } from "@/schema/stats/cross-country";
import { gameStatDiamond } from "@/schema/stats/diamond";
import { gameStatInvasion } from "@/schema/stats/invasion";
import { gameStatTennis } from "@/schema/stats/tennis";
import { gameStatTrackField } from "@/schema/stats/track-field";
import { gameStatVolleyball } from "@/schema/stats/volleyball";
import { gameStatRugby } from "@/schema/stats/rugby";
import { gameStatBasketball } from "@/schema/stats/basketball";
import {
  getEffectiveGameStatus,
  type GameStatus,
} from "@/lib/game/effective-status";
import {
  statShapeBySport,
  type Gender,
  type SportName,
  type StatShape,
} from "@/config/school.config";
import { findPrs, formatEventName } from "@/lib/game/marks";

export interface SeasonLogEntry {
  gameId: string;
  opponent: string;
  date: string;
  eventName?: string;
  resultType?: "time" | "distance";
  resultValue?: number;
  place: number | null;
  /** True when this mark beat all of the athlete's earlier marks in the event (shown gold). */
  isPr?: boolean;
}

export type SportSummary =
  | { kind: "totals"; totals: Record<string, number> }
  | { kind: "log"; entries: SeasonLogEntry[] }
  | {
      kind: "record";
      wins: number;
      losses: number;
      setsWon?: number;
      setsLost?: number;
    };

export interface TeamRollup {
  teamId: string;
  sport: SportName;
  gender: Gender;
  shape: StatShape;
  gamesPlayed: number;
  gamesRecorded: number;
  summary: SportSummary;
}

export interface AthleteSeasonRollup {
  athleteId: string;
  firstName: string;
  lastName: string;
  teams: TeamRollup[];
  gamesPlayed: number;
  gamesRecorded: number;
}

/** Pure: how many of a team's games have been played so far (FR-004's denominator). */
export function countGamesPlayed(
  games: { status: GameStatus; date: string }[],
  sport: SportName,
): number {
  return games.filter(
    (g) => getEffectiveGameStatus(g.status, g.date, sport) !== "scheduled",
  ).length;
}

/** Pure: sums a flat numeric shape's per-game rows into season totals. */
export function sumFlatRows(
  rows: Record<string, number>[],
  fields: readonly string[],
): Record<string, number> {
  const totals: Record<string, number> = {};
  for (const field of fields) {
    totals[field] = 0;
  }
  for (const row of rows) {
    for (const field of fields) {
      totals[field] = (totals[field] ?? 0) + (row[field] ?? 0);
    }
  }
  return totals;
}

/** Pure: combines this athlete's per-team rollups into overall X-of-Y totals (US3 Acceptance Scenarios 1-3). */
export function buildAthleteSeasonRollup(
  athleteInfo: { athleteId: string; firstName: string; lastName: string },
  teams: TeamRollup[],
): AthleteSeasonRollup {
  return {
    ...athleteInfo,
    teams,
    gamesPlayed: teams.reduce((sum, t) => sum + t.gamesPlayed, 0),
    gamesRecorded: teams.reduce((sum, t) => sum + t.gamesRecorded, 0),
  };
}

const INVASION_FIELDS = ["goals", "assists", "shots", "saves"] as const;
const VOLLEYBALL_FIELDS = [
  "kills",
  "assists",
  "digs",
  "aces",
  "blocks",
] as const;
const DIAMOND_FIELDS = [
  "atBats",
  "hits",
  "runs",
  "rbis",
  "walks",
  "strikeouts",
] as const;
const RUGBY_FIELDS = ["tries", "conversions", "penaltyGoals"] as const;
const BASKETBALL_FIELDS = [
  "points",
  "rebounds",
  "assists",
  "steals",
  "blocks",
  "turnovers",
  "fouls",
] as const;

async function selectInvasionRows(teamId: string, athleteId: string) {
  return db
    .select({
      goals: gameStatInvasion.goals,
      assists: gameStatInvasion.assists,
      shots: gameStatInvasion.shots,
      saves: gameStatInvasion.saves,
    })
    .from(gameStatInvasion)
    .innerJoin(game, eq(gameStatInvasion.gameId, game.id))
    .where(
      and(
        eq(game.teamId, teamId),
        eq(gameStatInvasion.athleteId, athleteId),
        isNull(game.deletedAt),
      ),
    );
}

async function selectVolleyballRows(teamId: string, athleteId: string) {
  return db
    .select({
      kills: gameStatVolleyball.kills,
      assists: gameStatVolleyball.assists,
      digs: gameStatVolleyball.digs,
      aces: gameStatVolleyball.aces,
      blocks: gameStatVolleyball.blocks,
    })
    .from(gameStatVolleyball)
    .innerJoin(game, eq(gameStatVolleyball.gameId, game.id))
    .where(
      and(
        eq(game.teamId, teamId),
        eq(gameStatVolleyball.athleteId, athleteId),
        isNull(game.deletedAt),
      ),
    );
}

async function selectDiamondRows(teamId: string, athleteId: string) {
  return db
    .select({
      atBats: gameStatDiamond.atBats,
      hits: gameStatDiamond.hits,
      runs: gameStatDiamond.runs,
      rbis: gameStatDiamond.rbis,
      walks: gameStatDiamond.walks,
      strikeouts: gameStatDiamond.strikeouts,
    })
    .from(gameStatDiamond)
    .innerJoin(game, eq(gameStatDiamond.gameId, game.id))
    .where(
      and(
        eq(game.teamId, teamId),
        eq(gameStatDiamond.athleteId, athleteId),
        isNull(game.deletedAt),
      ),
    );
}

async function selectRugbyRows(teamId: string, athleteId: string) {
  return db
    .select({
      tries: gameStatRugby.tries,
      conversions: gameStatRugby.conversions,
      penaltyGoals: gameStatRugby.penaltyGoals,
    })
    .from(gameStatRugby)
    .innerJoin(game, eq(gameStatRugby.gameId, game.id))
    .where(
      and(
        eq(game.teamId, teamId),
        eq(gameStatRugby.athleteId, athleteId),
        isNull(game.deletedAt),
      ),
    );
}

async function selectCrossCountryLog(
  teamId: string,
  athleteId: string,
): Promise<SeasonLogEntry[]> {
  const rows = await db
    .select({
      gameId: game.id,
      opponent: game.opponent,
      date: game.date,
      resultValue: gameStatCrossCountry.timeSeconds,
      place: gameStatCrossCountry.place,
    })
    .from(gameStatCrossCountry)
    .innerJoin(game, eq(gameStatCrossCountry.gameId, game.id))
    .where(
      and(
        eq(game.teamId, teamId),
        eq(gameStatCrossCountry.athleteId, athleteId),
        isNull(game.deletedAt),
      ),
    );
  // Always a time: the column itself carries no resultType, so it is filled in here.
  return rows.map((r) => ({ ...r, resultType: "time" as const }));
}

async function selectTrackFieldLog(
  teamId: string,
  athleteId: string,
): Promise<SeasonLogEntry[]> {
  const entries = await selectTrackFieldRows(teamId, athleteId);
  // Flag PRs: compare each mark with this athlete's earlier marks in the same event.
  const prs = findPrs(
    entries.map((e) => ({
      key: formatEventName(e.eventName ?? ""),
      date: String(e.date),
      value: e.resultValue ?? 0,
      resultType: e.resultType ?? "time",
    })),
  );
  return entries.map((e, i) => ({ ...e, isPr: prs.has(i) }));
}

async function selectTrackFieldRows(teamId: string, athleteId: string) {
  return db
    .select({
      gameId: game.id,
      opponent: game.opponent,
      date: game.date,
      eventName: gameStatTrackField.eventName,
      resultType: gameStatTrackField.resultType,
      resultValue: gameStatTrackField.resultValue,
      place: gameStatTrackField.place,
    })
    .from(gameStatTrackField)
    .innerJoin(game, eq(gameStatTrackField.gameId, game.id))
    .where(
      and(
        eq(game.teamId, teamId),
        eq(gameStatTrackField.athleteId, athleteId),
        isNull(game.deletedAt),
      ),
    );
}

async function selectBasketballRows(teamId: string, athleteId: string) {
  return db
    .select({
      points: gameStatBasketball.points,
      rebounds: gameStatBasketball.rebounds,
      assists: gameStatBasketball.assists,
      steals: gameStatBasketball.steals,
      blocks: gameStatBasketball.blocks,
      turnovers: gameStatBasketball.turnovers,
      fouls: gameStatBasketball.fouls,
    })
    .from(gameStatBasketball)
    .innerJoin(game, eq(gameStatBasketball.gameId, game.id))
    .where(
      and(
        eq(game.teamId, teamId),
        eq(gameStatBasketball.athleteId, athleteId),
        isNull(game.deletedAt),
      ),
    );
}

async function selectTennisRows(teamId: string, athleteId: string) {
  return db
    .select({
      matchResult: gameStatTennis.matchResult,
      setsWon: gameStatTennis.setsWon,
      setsLost: gameStatTennis.setsLost,
    })
    .from(gameStatTennis)
    .innerJoin(game, eq(gameStatTennis.gameId, game.id))
    .where(
      and(
        eq(game.teamId, teamId),
        eq(gameStatTennis.athleteId, athleteId),
        isNull(game.deletedAt),
      ),
    );
}

/** One summary function per stat shape (T049) — queries this athlete's rows for the team, then aggregates. */
async function summarizeShapeForAthlete(
  shape: StatShape,
  teamId: string,
  athleteId: string,
): Promise<{ summary: SportSummary; gamesRecorded: number }> {
  switch (shape) {
    case "invasion": {
      const rows = await selectInvasionRows(teamId, athleteId);
      return {
        summary: { kind: "totals", totals: sumFlatRows(rows, INVASION_FIELDS) },
        gamesRecorded: rows.length,
      };
    }
    case "volleyball": {
      const rows = await selectVolleyballRows(teamId, athleteId);
      return {
        summary: {
          kind: "totals",
          totals: sumFlatRows(rows, VOLLEYBALL_FIELDS),
        },
        gamesRecorded: rows.length,
      };
    }
    case "diamond": {
      const rows = await selectDiamondRows(teamId, athleteId);
      return {
        summary: { kind: "totals", totals: sumFlatRows(rows, DIAMOND_FIELDS) },
        gamesRecorded: rows.length,
      };
    }
    case "rugby": {
      const rows = await selectRugbyRows(teamId, athleteId);
      return {
        summary: { kind: "totals", totals: sumFlatRows(rows, RUGBY_FIELDS) },
        gamesRecorded: rows.length,
      };
    }
    case "basketball": {
      const rows = await selectBasketballRows(teamId, athleteId);
      return {
        summary: {
          kind: "totals",
          totals: sumFlatRows(rows, BASKETBALL_FIELDS),
        },
        gamesRecorded: rows.length,
      };
    }
    case "crossCountry": {
      const entries = await selectCrossCountryLog(teamId, athleteId);
      return {
        summary: { kind: "log", entries },
        gamesRecorded: entries.length,
      };
    }
    case "trackAndField": {
      const entries = await selectTrackFieldLog(teamId, athleteId);
      return {
        summary: { kind: "log", entries },
        gamesRecorded: new Set(entries.map((e) => e.gameId)).size,
      };
    }
    case "tennis": {
      const rows = await selectTennisRows(teamId, athleteId);
      return {
        summary: {
          kind: "record",
          wins: rows.filter((r) => r.matchResult === "win").length,
          losses: rows.filter((r) => r.matchResult === "loss").length,
          setsWon: rows.reduce((sum, r) => sum + r.setsWon, 0),
          setsLost: rows.reduce((sum, r) => sum + r.setsLost, 0),
        },
        gamesRecorded: rows.length,
      };
    }
  }
}

/** Read path for the athlete profile page (T050) — data-model.md's computed SeasonRollup. */
export async function getAthleteSeasonRollup(
  athleteId: string,
): Promise<AthleteSeasonRollup | null> {
  const athleteRows = await db
    .select()
    .from(athlete)
    .where(eq(athlete.id, athleteId))
    .limit(1);
  const athleteRow = athleteRows[0];
  // A hidden athlete (legal audit T1.5) behaves as if they do not exist: the
  // profile pages 404 and the AI search tools find nothing.
  if (!athleteRow || athleteRow.isHidden) {
    return null;
  }

  const teamRows = await db
    .select({ teamId: team.id, sport: team.sport, gender: team.gender })
    .from(rosterEntry)
    .innerJoin(team, eq(rosterEntry.teamId, team.id))
    .where(eq(rosterEntry.athleteId, athleteId));

  const teams: TeamRollup[] = [];
  for (const row of teamRows) {
    const sport = row.sport as SportName;
    const shape = statShapeBySport[sport];
    const gamesForTeam = await db
      .select({ status: game.gameStatus, date: game.date })
      .from(game)
      .where(and(eq(game.teamId, row.teamId), isNull(game.deletedAt)));
    const { summary, gamesRecorded } = await summarizeShapeForAthlete(
      shape,
      row.teamId,
      athleteId,
    );
    teams.push({
      teamId: row.teamId,
      sport,
      gender: row.gender,
      shape,
      gamesPlayed: countGamesPlayed(gamesForTeam, sport),
      gamesRecorded,
      summary,
    });
  }

  return buildAthleteSeasonRollup(
    {
      athleteId,
      firstName: athleteRow.firstName,
      lastName: athleteRow.lastName,
    },
    teams,
  );
}
