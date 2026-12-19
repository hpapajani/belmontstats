import { and, eq, isNull } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { athlete, athleteNickname, game, rosterEntry, season, team } from "@/schema";
import { asc } from "drizzle-orm";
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
import { compareEvents, findPrs, formatEventName } from "@/lib/game/marks";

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

/** An athlete's best mark in one event over their whole career in the sport. */
export interface PersonalRecord {
  eventName: string;
  resultType: "time" | "distance";
  resultValue: number;
  gameId: string;
  opponent: string;
  date: string;
}

export type SportSummary =
  | { kind: "totals"; totals: Record<string, number> }
  | {
      kind: "log";
      entries: SeasonLogEntry[];
      /** Track only: career bests, set on the newest season's section so they show once. */
      records?: PersonalRecord[];
    }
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
  /** Admin-uploaded photos (null = none: the page shows the silhouette / default banner). */
  avatarUrl?: string | null;
  bannerDesktopUrl?: string | null;
  bannerMobileUrl?: string | null;
  /** Shown under the name. */
  nicknames?: string[];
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
  athleteInfo: {
    athleteId: string;
    firstName: string;
    lastName: string;
    avatarUrl?: string | null;
    bannerDesktopUrl?: string | null;
    bannerMobileUrl?: string | null;
    nicknames?: string[];
  },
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
  const [teamRow] = await db
    .select({ sport: team.sport, gender: team.gender })
    .from(team)
    .where(eq(team.id, teamId));
  if (!teamRow) return entries;
  // PR = best ever in this sport, so compare against ALL seasons, not just this one.
  const history = await selectTrackFieldHistory(
    athleteId,
    teamRow.sport,
    teamRow.gender,
  );
  const prs = findPrs(
    history.map((h) => ({
      key: formatEventName(h.eventName),
      date: String(h.date),
      value: h.resultValue,
      resultType: h.resultType,
    })),
  );
  // Remember which (meet, event, mark) combos were PRs, then tag this season's rows.
  const prKeys = new Set<string>();
  history.forEach((h, i) => {
    if (prs.has(i)) prKeys.add(`${h.gameId}|${formatEventName(h.eventName)}|${h.resultValue}`);
  });
  return entries.map((e) => ({
    ...e,
    isPr: prKeys.has(`${e.gameId}|${formatEventName(e.eventName ?? "")}|${e.resultValue}`),
  }));
}

/** Every track result this athlete has in this sport and gender, across all seasons. */
async function selectTrackFieldHistory(
  athleteId: string,
  sport: string,
  gender: Gender,
) {
  return db
    .select({
      gameId: game.id,
      opponent: game.opponent,
      date: game.date,
      eventName: gameStatTrackField.eventName,
      resultType: gameStatTrackField.resultType,
      resultValue: gameStatTrackField.resultValue,
    })
    .from(gameStatTrackField)
    .innerJoin(game, eq(gameStatTrackField.gameId, game.id))
    .innerJoin(team, eq(game.teamId, team.id))
    .where(
      and(
        eq(gameStatTrackField.athleteId, athleteId),
        eq(team.sport, sport as SportName),
        eq(team.gender, gender),
        isNull(game.deletedAt),
      ),
    );
}

/** Best mark per event across a whole career in the sport, in official meet order. */
async function buildPersonalRecords(
  athleteId: string,
  sport: string,
  gender: Gender,
): Promise<PersonalRecord[]> {
  const history = await selectTrackFieldHistory(athleteId, sport, gender);
  const best = new Map<string, PersonalRecord>();
  for (const h of history) {
    const label = formatEventName(h.eventName);
    const cur = best.get(label);
    const better =
      !cur ||
      (h.resultType === "time"
        ? h.resultValue < cur.resultValue
        : h.resultValue > cur.resultValue);
    if (better) {
      best.set(label, {
        eventName: label,
        resultType: h.resultType,
        resultValue: h.resultValue,
        gameId: h.gameId,
        opponent: h.opponent,
        date: String(h.date),
      });
    }
  }
  return [...best.values()].sort(compareEvents);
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
    .select({
      teamId: team.id,
      sport: team.sport,
      gender: team.gender,
      seasonStart: season.startDate,
    })
    .from(rosterEntry)
    .innerJoin(team, eq(rosterEntry.teamId, team.id))
    .innerJoin(season, eq(team.seasonId, season.id))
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
    // Career PR table: attach it once per sport, to the newest season's section.
    if (shape === "trackAndField" && summary.kind === "log") {
      const newest = teamRows
        .filter((r) => r.sport === row.sport && r.gender === row.gender)
        .reduce((a, b) => (String(b.seasonStart) > String(a.seasonStart) ? b : a));
      if (newest.teamId === row.teamId) {
        summary.records = await buildPersonalRecords(athleteId, row.sport, row.gender);
      }
    }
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
      avatarUrl: athleteRow.avatarUrl,
      bannerDesktopUrl: athleteRow.bannerDesktopUrl,
      bannerMobileUrl: athleteRow.bannerMobileUrl,
      nicknames: await getNicknames(athleteId),
    },
    teams,
  );
}

/**
 * An athlete's nicknames, in the admin's order. If the nickname table has not been created in the
 * database yet (see scripts/sql/2026-12-athlete-merge-tables.sql), this returns no nicknames instead of
 * breaking the whole public athlete page. Postgres error 42P01 means "table does not exist".
 */
async function getNicknames(athleteId: string): Promise<string[]> {
  try {
    const rows = await db
      .select({ nickname: athleteNickname.nickname })
      .from(athleteNickname)
      .where(eq(athleteNickname.athleteId, athleteId))
      .orderBy(asc(athleteNickname.position));
    return rows.map((r) => r.nickname);
  } catch (error) {
    const code = (error as { code?: string; cause?: { code?: string } })?.code ?? (error as { cause?: { code?: string } })?.cause?.code;
    if (code === "42P01") return [];
    throw error;
  }
}
