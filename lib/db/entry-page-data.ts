import { and, eq, isNull } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { athlete, game, rosterEntry, team } from "@/schema";
import {
  statShapeBySport,
  type SportName,
  type StatShape,
} from "@/config/school.config";
import { canEnterStats, getEffectiveGameStatus } from "@/lib/game/effective-status";

export interface EntryPageAthlete {
  id: string;
  firstName: string;
  lastName: string;
  jerseyNumber: number | null;
  /** Live tracking: shows the GK badge on this player's tile. */
  isGoalie: boolean;
}

export interface EntryPageData {
  gameId: string;
  opponent: string;
  date: string;
  sport: SportName;
  shape: StatShape;
  roster: EntryPageAthlete[];
}

/**
 * Read-side data for the PIN-gated entry form — never exposes pin_hash.
 * T067 (FR-047): for the 4 auto-synced sports, returns `null` (→ 404)
 * for a `no_data_available`/never-synced game — no from-scratch entry
 * exists for these sports at all, only the post-sync correction path
 * once a game reaches `stats_synced`. This is the page-level check;
 * `EditGameButton` (T068) is the link-level defense-in-depth for the
 * same rule.
 */
export async function getEntryPageData(
  gameId: string,
  /** Admin override: show the entry screen even when entry is switched off for this game. */
  asAdmin = false,
): Promise<EntryPageData | null> {
  const rows = await db
    .select({
      opponent: game.opponent,
      date: game.date,
      gameStatus: game.gameStatus,
      sport: team.sport,
      teamId: team.id,
    })
    .from(game)
    .innerJoin(team, eq(game.teamId, team.id))
    .where(and(eq(game.id, gameId), isNull(game.deletedAt)))
    .limit(1);

  const gameRow = rows[0];
  if (!gameRow) {
    return null;
  }

  const sport = gameRow.sport as SportName;
  const effectiveStatus = getEffectiveGameStatus(
    gameRow.gameStatus,
    gameRow.date,
    sport,
  );
  if (!asAdmin && !canEnterStats(effectiveStatus, sport)) {
    return null;
  }

  const roster = await db
    .select({
      id: athlete.id,
      firstName: athlete.firstName,
      lastName: athlete.lastName,
      jerseyNumber: rosterEntry.jerseyNumber,
      isGoalie: rosterEntry.isGoalie,
    })
    .from(rosterEntry)
    .innerJoin(athlete, eq(rosterEntry.athleteId, athlete.id))
    .where(eq(rosterEntry.teamId, gameRow.teamId));

  return {
    gameId,
    opponent: gameRow.opponent,
    date: gameRow.date,
    sport,
    shape: statShapeBySport[sport],
    roster,
  };
}
