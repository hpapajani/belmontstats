import { and, eq, inArray, isNull, lte } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { athlete, game, team } from "@/schema";
import { gameStatInvasion } from "@/schema/stats/invasion";
import { gameStatVolleyball } from "@/schema/stats/volleyball";
import { gameStatDiamond } from "@/schema/stats/diamond";
import { gameStatCrossCountry } from "@/schema/stats/cross-country";
import { gameStatTrackField } from "@/schema/stats/track-field";
import { gameStatTennis } from "@/schema/stats/tennis";
import { gameStatRugby } from "@/schema/stats/rugby";
import { gameStatBasketball } from "@/schema/stats/basketball";
import {
  statShapeBySport,
  type Gender,
  type SportName,
  type StatShape,
} from "@/config/school.config";
import {
  getEffectiveGameStatus,
  type GameStatus,
} from "@/lib/game/effective-status";
import { findPrs, formatEventName, type PrCandidate } from "@/lib/game/marks";

export interface BoxScoreMeta {
  gameId: string;
  opponent: string;
  date: string;
  homeAway: "home" | "away";
  sport: SportName;
  gender: Gender;
  shape: StatShape;
  status: GameStatus;
  /** Set only for a final_score_only game (FR-012/FR-018) — null otherwise. */
  teamScore: number | null;
  opponentScore: number | null;
}

export async function getBoxScoreMeta(
  gameId: string,
): Promise<BoxScoreMeta | null> {
  const rows = await db
    .select({
      opponent: game.opponent,
      date: game.date,
      homeAway: game.homeAway,
      gameStatus: game.gameStatus,
      teamScore: game.teamScore,
      opponentScore: game.opponentScore,
      sport: team.sport,
      gender: team.gender,
    })
    .from(game)
    .innerJoin(team, eq(game.teamId, team.id))
    .where(and(eq(game.id, gameId), isNull(game.deletedAt)))
    .limit(1);
  const row = rows[0];
  if (!row) {
    return null;
  }
  const sport = row.sport as SportName;
  return {
    gameId,
    gender: row.gender,
    opponent: row.opponent,
    date: row.date,
    homeAway: row.homeAway,
    sport,
    shape: statShapeBySport[sport],
    status: getEffectiveGameStatus(row.gameStatus, row.date, sport),
    teamScore: row.teamScore,
    opponentScore: row.opponentScore,
  };
}

export interface AthleteName {
  athleteId: string;
  firstName: string;
  lastName: string;
}

export type FlatAthleteStats = AthleteName & Record<string, string | number>;

export interface AthleteEvent {
  eventName: string;
  resultType?: "time" | "distance";
  resultValue: number;
  place: number | null;
  /** True when this beat all of the athlete's earlier marks in the event (shown as a gold time). */
  isPr?: boolean;
}

export interface EventAthleteStats extends AthleteName {
  events: AthleteEvent[];
}

async function selectInvasion(gameId: string): Promise<FlatAthleteStats[]> {
  return db
    .select({
      athleteId: athlete.id,
      firstName: athlete.firstName,
      lastName: athlete.lastName,
      goals: gameStatInvasion.goals,
      assists: gameStatInvasion.assists,
      shots: gameStatInvasion.shots,
      saves: gameStatInvasion.saves,
    })
    .from(gameStatInvasion)
    .innerJoin(athlete, eq(gameStatInvasion.athleteId, athlete.id))
    .where(eq(gameStatInvasion.gameId, gameId));
}

async function selectVolleyball(gameId: string): Promise<FlatAthleteStats[]> {
  return db
    .select({
      athleteId: athlete.id,
      firstName: athlete.firstName,
      lastName: athlete.lastName,
      kills: gameStatVolleyball.kills,
      assists: gameStatVolleyball.assists,
      digs: gameStatVolleyball.digs,
      aces: gameStatVolleyball.aces,
      blocks: gameStatVolleyball.blocks,
    })
    .from(gameStatVolleyball)
    .innerJoin(athlete, eq(gameStatVolleyball.athleteId, athlete.id))
    .where(eq(gameStatVolleyball.gameId, gameId));
}

async function selectDiamond(gameId: string): Promise<FlatAthleteStats[]> {
  return db
    .select({
      athleteId: athlete.id,
      firstName: athlete.firstName,
      lastName: athlete.lastName,
      atBats: gameStatDiamond.atBats,
      hits: gameStatDiamond.hits,
      runs: gameStatDiamond.runs,
      rbis: gameStatDiamond.rbis,
      walks: gameStatDiamond.walks,
      strikeouts: gameStatDiamond.strikeouts,
    })
    .from(gameStatDiamond)
    .innerJoin(athlete, eq(gameStatDiamond.athleteId, athlete.id))
    .where(eq(gameStatDiamond.gameId, gameId));
}

async function selectRugby(gameId: string): Promise<FlatAthleteStats[]> {
  return db
    .select({
      athleteId: athlete.id,
      firstName: athlete.firstName,
      lastName: athlete.lastName,
      tries: gameStatRugby.tries,
      conversions: gameStatRugby.conversions,
      penaltyGoals: gameStatRugby.penaltyGoals,
    })
    .from(gameStatRugby)
    .innerJoin(athlete, eq(gameStatRugby.athleteId, athlete.id))
    .where(eq(gameStatRugby.gameId, gameId));
}

/** basketball: its own table, so the public box score can show points, rebounds, steals and so on. */
async function selectBasketball(gameId: string): Promise<FlatAthleteStats[]> {
  return db
    .select({
      athleteId: athlete.id,
      firstName: athlete.firstName,
      lastName: athlete.lastName,
      points: gameStatBasketball.points,
      rebounds: gameStatBasketball.rebounds,
      assists: gameStatBasketball.assists,
      steals: gameStatBasketball.steals,
      blocks: gameStatBasketball.blocks,
      turnovers: gameStatBasketball.turnovers,
      fouls: gameStatBasketball.fouls,
    })
    .from(gameStatBasketball)
    .innerJoin(athlete, eq(gameStatBasketball.athleteId, athlete.id))
    .where(eq(gameStatBasketball.gameId, gameId));
}

async function selectCrossCountry(gameId: string): Promise<FlatAthleteStats[]> {
  const rows = await db
    .select({
      athleteId: athlete.id,
      firstName: athlete.firstName,
      lastName: athlete.lastName,
      timeSeconds: gameStatCrossCountry.timeSeconds,
      place: gameStatCrossCountry.place,
    })
    .from(gameStatCrossCountry)
    .innerJoin(athlete, eq(gameStatCrossCountry.athleteId, athlete.id))
    .where(eq(gameStatCrossCountry.gameId, gameId));
  return rows.map((r) => ({ ...r, place: r.place ?? 0 }));
}

async function selectTennis(
  gameId: string,
): Promise<
  (AthleteName & { setsWon: number; setsLost: number; matchResult: string })[]
> {
  return db
    .select({
      athleteId: athlete.id,
      firstName: athlete.firstName,
      lastName: athlete.lastName,
      setsWon: gameStatTennis.setsWon,
      setsLost: gameStatTennis.setsLost,
      matchResult: gameStatTennis.matchResult,
    })
    .from(gameStatTennis)
    .innerJoin(athlete, eq(gameStatTennis.athleteId, athlete.id))
    .where(eq(gameStatTennis.gameId, gameId));
}

function groupEvents<T extends { resultType?: "time" | "distance" }>(
  rows: (AthleteName & {
    eventName: string;
    resultValue: number;
    place: number | null;
  } & T)[],
): EventAthleteStats[] {
  const byAthlete = new Map<string, EventAthleteStats>();
  for (const row of rows) {
    const existing = byAthlete.get(row.athleteId);
    const event: AthleteEvent = {
      eventName: row.eventName,
      resultType: row.resultType,
      resultValue: row.resultValue,
      place: row.place,
    };
    if (existing) {
      existing.events.push(event);
    } else {
      byAthlete.set(row.athleteId, {
        athleteId: row.athleteId,
        firstName: row.firstName,
        lastName: row.lastName,
        events: [event],
      });
    }
  }
  return [...byAthlete.values()];
}

async function selectTrackField(gameId: string): Promise<EventAthleteStats[]> {
  const rows = await db
    .select({
      athleteId: athlete.id,
      firstName: athlete.firstName,
      lastName: athlete.lastName,
      eventName: gameStatTrackField.eventName,
      resultType: gameStatTrackField.resultType,
      resultValue: gameStatTrackField.resultValue,
      place: gameStatTrackField.place,
    })
    .from(gameStatTrackField)
    .innerJoin(athlete, eq(gameStatTrackField.athleteId, athlete.id))
    .where(eq(gameStatTrackField.gameId, gameId));
  const grouped = groupEvents(rows);
  await markPersonalRecords(gameId, grouped);
  return grouped;
}

/**
 * Sets isPr on each event row: a PR is a mark that beats every earlier mark
 * the same athlete has in the same event in this sport and gender, across all
 * seasons (so indoor and outdoor records stay separate). Only strictly earlier meets count.
 */
async function markPersonalRecords(
  gameId: string,
  athletes: EventAthleteStats[],
): Promise<void> {
  if (athletes.length === 0) return;
  const [thisGame] = await db
    .select({ sport: team.sport, gender: team.gender, date: game.date })
    .from(game)
    .innerJoin(team, eq(game.teamId, team.id))
    .where(eq(game.id, gameId));
  if (!thisGame) return;

  // Every mark these athletes have for this team, in this meet and earlier ones.
  const history = await db
    .select({
      athleteId: gameStatTrackField.athleteId,
      eventName: gameStatTrackField.eventName,
      resultType: gameStatTrackField.resultType,
      resultValue: gameStatTrackField.resultValue,
      date: game.date,
      gameId: game.id,
    })
    .from(gameStatTrackField)
    .innerJoin(game, eq(gameStatTrackField.gameId, game.id))
    .innerJoin(team, eq(game.teamId, team.id))
    .where(
      and(
        inArray(
          gameStatTrackField.athleteId,
          athletes.map((a) => a.athleteId),
        ),
        eq(team.sport, thisGame.sport),
        eq(team.gender, thisGame.gender),
        isNull(game.deletedAt),
        lte(game.date, thisGame.date),
      ),
    );

  const candidates: PrCandidate[] = history.map((h) => ({
    key: `${h.athleteId}|${formatEventName(h.eventName)}`,
    date: String(h.date),
    value: h.resultValue,
    resultType: h.resultType,
  }));
  const prIndexes = findPrs(candidates);
  const prKeys = new Set<string>(); // "athleteId|event" pairs that set a PR in THIS meet
  history.forEach((h, i) => {
    if (h.gameId === gameId && prIndexes.has(i)) {
      prKeys.add(
        `${h.athleteId}|${formatEventName(h.eventName)}|${h.resultValue}`,
      );
    }
  });
  for (const a of athletes) {
    for (const e of a.events) {
      e.isPr = prKeys.has(
        `${a.athleteId}|${formatEventName(e.eventName)}|${e.resultValue}`,
      );
    }
  }
}

export type BoxScoreStats =
  | { kind: "flat"; rows: FlatAthleteStats[] }
  | { kind: "events"; rows: EventAthleteStats[] }
  | { kind: "tennis"; rows: Awaited<ReturnType<typeof selectTennis>> };

/**
 * Legal audit T1.5: a hidden athlete's stats stay in the box score (so the
 * team totals still add up) but their name is replaced with "Athlete 1",
 * "Athlete 2", and so on. Works on every row shape because they all carry
 * `athleteId`, `firstName` and `lastName`.
 */
export async function maskHiddenAthletes(
  stats: BoxScoreStats,
): Promise<BoxScoreStats> {
  const rows = stats.rows as AthleteName[];
  if (rows.length === 0) {
    return stats;
  }
  const hiddenRows = await db
    .select({ id: athlete.id })
    .from(athlete)
    .where(
      and(
        inArray(
          athlete.id,
          rows.map((r) => r.athleteId),
        ),
        eq(athlete.isHidden, true),
      ),
    );
  if (hiddenRows.length === 0) {
    return stats;
  }
  const hiddenIds = new Set(hiddenRows.map((r) => r.id));
  let counter = 0;
  for (const row of rows) {
    if (hiddenIds.has(row.athleteId)) {
      counter += 1;
      row.firstName = "Athlete";
      row.lastName = String(counter);
    }
  }
  return stats;
}

/** Fetches the recorded stat rows for a game, shaped per its sport (data-model.md's typed per-sport tables). Hidden athletes' names are masked. */
export async function getBoxScoreStats(
  shape: StatShape,
  gameId: string,
): Promise<BoxScoreStats> {
  return maskHiddenAthletes(await loadBoxScoreStats(shape, gameId));
}

async function loadBoxScoreStats(
  shape: StatShape,
  gameId: string,
): Promise<BoxScoreStats> {
  switch (shape) {
    case "invasion":
      return { kind: "flat", rows: await selectInvasion(gameId) };
    case "volleyball":
      return { kind: "flat", rows: await selectVolleyball(gameId) };
    case "diamond":
      return { kind: "flat", rows: await selectDiamond(gameId) };
    case "rugby":
      return { kind: "flat", rows: await selectRugby(gameId) };
    case "basketball":
      return { kind: "flat", rows: await selectBasketball(gameId) };
    case "crossCountry":
      return { kind: "flat", rows: await selectCrossCountry(gameId) };
    case "tennis":
      return { kind: "tennis", rows: await selectTennis(gameId) };
    case "trackAndField":
      return { kind: "events", rows: await selectTrackField(gameId) };
  }
}
