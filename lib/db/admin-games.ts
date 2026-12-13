import { and, eq, isNull } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { contributionRecord, game, team } from "@/schema";
import { generatePin, hashPin } from "@/lib/auth/hash";
import { formatSportLabel } from "@/lib/game/labels";
import {
  getEffectiveGameStatus,
  type GameStatus,
} from "@/lib/game/effective-status";
import type { SportName } from "@/config/school.config";
import {
  DuplicateGameError,
  EmptyOpponentError,
  RecordNotFoundError,
} from "@/lib/errors";
import { safeRevalidatePath } from "@/lib/cache/revalidate";
import { gameAlreadyExists } from "@/lib/scraper/maxpreps-backfill";

export interface AdminGameRow {
  gameId: string;
  teamId: string;
  team: string;
  opponent: string;
  date: string;
  homeAway: "home" | "away";
  gameStatus: GameStatus;
  pinStatus: "active" | "revoked";
  teamScore?: number | null;
  opponentScore?: number | null;
  startTime?: string | null;
  eventName?: string | null;
}

/** T062 (US6): admin games-by-status view (contracts/admin-auth.md `GET /admin/games`). */
export async function getAdminGamesList(): Promise<AdminGameRow[]> {
  const rows = await db
    .select({
      gameId: game.id,
      teamId: game.teamId,
      opponent: game.opponent,
      date: game.date,
      homeAway: game.homeAway,
      gameStatus: game.gameStatus,
      pinRevoked: game.pinRevoked,
      teamScore: game.teamScore,
      opponentScore: game.opponentScore,
      startTime: game.startTime,
      eventName: game.eventName,
      sport: team.sport,
      gender: team.gender,
    })
    .from(game)
    .innerJoin(team, eq(game.teamId, team.id))
    .where(isNull(game.deletedAt))
    .orderBy(game.date);

  return rows.map((r) => ({
    gameId: r.gameId,
    teamId: r.teamId,
    team: formatSportLabel(r.sport as SportName, r.gender),
    opponent: r.opponent,
    date: r.date,
    homeAway: r.homeAway,
    gameStatus: getEffectiveGameStatus(
      r.gameStatus,
      r.date,
      r.sport as SportName,
    ),
    // 003-v3-roadmap/admin-panel-ux FR-005: visible on the list without opening the edit view.
    pinStatus: r.pinRevoked ? "revoked" : "active",
    teamScore: r.teamScore,
    opponentScore: r.opponentScore,
    startTime: r.startTime,
    eventName: r.eventName,
  }));
}

export interface EditGameInput {
  gameId: string;
  opponent?: string;
  date?: string;
  homeAway?: "home" | "away";
  teamScore?: number | null;
  opponentScore?: number | null;
  startTime?: string | null;
  eventName?: string | null;
  ipAddress: string;
}

/**
 * FR-001-004 (003-v3-roadmap/admin-panel-ux): edits a game's opponent/
 * date/home-away in place. Audited as an "edit" ContributionRecord
 * (ARCH-002/FR-018) — reuses the existing action value, the same class
 * of mutation `editRosterEntry()` already audits.
 */
export async function editGame(input: EditGameInput): Promise<void> {
  if (input.opponent !== undefined && input.opponent.trim().length === 0) {
    throw new EmptyOpponentError();
  }

  await db.transaction(async (tx) => {
    const [existing] = await tx
      .select({ id: game.id })
      .from(game)
      .where(and(eq(game.id, input.gameId), isNull(game.deletedAt)))
      .limit(1);
    if (!existing) {
      throw new RecordNotFoundError("Game");
    }

    const updates: Record<string, unknown> = {};
    if (input.opponent !== undefined) updates.opponent = input.opponent.trim();
    if (input.date !== undefined) updates.date = input.date;
    if (input.homeAway !== undefined) updates.homeAway = input.homeAway;
    if (input.teamScore !== undefined) updates.teamScore = input.teamScore;
    if (input.opponentScore !== undefined) updates.opponentScore = input.opponentScore;
    if (input.startTime !== undefined) {
      updates.startTime = input.startTime ? input.startTime.trim() : null;
    }
    if (input.eventName !== undefined) {
      updates.eventName = input.eventName ? input.eventName.trim() : null;
    }
    if (Object.keys(updates).length > 0) {
      await tx.update(game).set(updates).where(eq(game.id, input.gameId));
    }

    await tx.insert(contributionRecord).values({
      gameId: input.gameId,
      contributorName: "admin",
      action: "edit",
      resource: input.gameId,
      ipAddress: input.ipAddress,
    });
  });
  safeRevalidatePath("/admin/games");
}

export interface RevokeAndReissueResult {
  gameId: string;
  newPin: string;
}

/**
 * T063 (US6, FR-008, contracts/admin-auth.md): revokes the old PIN and
 * immediately issues a working new one in one step — replacing `pin_hash`
 * already makes the old code stop matching, so nothing further needs to
 * flip `pin_revoked` back on. Audited as a "revoke" ContributionRecord
 * (ARCH-002), actor "admin" since there's no per-admin identity to log.
 */
export async function revokeAndReissuePin(
  gameId: string,
  ipAddress: string,
): Promise<RevokeAndReissueResult> {
  const newPin = generatePin();
  const newHash = hashPin(newPin);

  return db.transaction(async (tx) => {
    const [existing] = await tx
      .select({ id: game.id })
      .from(game)
      .where(and(eq(game.id, gameId), isNull(game.deletedAt)))
      .limit(1);
    if (!existing) {
      throw new RecordNotFoundError("Game");
    }

    await tx
      .update(game)
      .set({ pinHash: newHash, pinRevoked: false })
      .where(eq(game.id, gameId));

    await tx.insert(contributionRecord).values({
      gameId,
      contributorName: "admin",
      action: "revoke",
      resource: gameId,
      ipAddress,
    });

    return { gameId, newPin };
  });
}

/**
 * FR-006/FR-007/FR-018 (003-v3-roadmap/admin-panel-ux): true revoke, no
 * reissue — unlike `revokeAndReissuePin()` above, this genuinely can
 * leave a game with no valid PIN (`pinHash` is NOT replaced). The client
 * is responsible for the confirmation gate (FR-007) before this fires.
 * Audited with the new `pin_revoke` action, distinct from the existing
 * (differently-meaning) "revoke" value (research.md #1).
 */
export async function revokePin(gameId: string, ipAddress: string): Promise<void> {
  await db.transaction(async (tx) => {
    const [existing] = await tx
      .select({ id: game.id })
      .from(game)
      .where(and(eq(game.id, gameId), isNull(game.deletedAt)))
      .limit(1);
    if (!existing) {
      throw new RecordNotFoundError("Game");
    }

    await tx.update(game).set({ pinRevoked: true }).where(eq(game.id, gameId));

    await tx.insert(contributionRecord).values({
      gameId,
      contributorName: "admin",
      action: "pin_revoke",
      resource: gameId,
      ipAddress,
    });
  });
  safeRevalidatePath("/admin/games");
}

/**
 * Soft-delete (admin-panel-ux delete-game feature): sets `deletedAt` rather
 * than a real DELETE — every FK referencing `game` (contribution_record,
 * game_stat_*, game_pending_result) is ON DELETE NO ACTION, so a hard
 * delete would fail once any stats/edits exist, and would destroy the
 * ARCH-002 audit trail for the games it *could* remove. Reversible by
 * clearing the column directly; no restore UI yet (not requested).
 * Audited with the existing "remove" action (already used for roster-
 * entry/Season/Team deletion, per contribution-record.ts's doc comment).
 */
export async function deleteGame(gameId: string, ipAddress: string): Promise<void> {
  await db.transaction(async (tx) => {
    const [existing] = await tx
      .select({ id: game.id })
      .from(game)
      .where(and(eq(game.id, gameId), isNull(game.deletedAt)))
      .limit(1);
    if (!existing) {
      throw new RecordNotFoundError("Game");
    }

    await tx.update(game).set({ deletedAt: new Date() }).where(eq(game.id, gameId));

    await tx.insert(contributionRecord).values({
      gameId,
      contributorName: "admin",
      action: "remove",
      resource: gameId,
      ipAddress,
    });
  });
  safeRevalidatePath("/admin/games");
}

export interface CreateGameInput {
  teamId: string;
  opponent?: string;
  date: string;
  homeAway: "home" | "away";
  startTime?: string | null;
  eventName?: string | null;
  teamScore?: number | null;
  opponentScore?: number | null;
  ipAddress: string;
}

export interface CreateGameResult {
  gameId: string;
  pin: string;
}

/**
 * FR-008/FR-009/FR-018 (003-v3-roadmap/admin-panel-ux): manual game
 * creation for scrimmages/non-synced opponents. Reuses the existing
 * `(team, date, opponent)` dedup key `maxpreps-backfill.ts` already
 * established (research.md #4) rather than inventing a new duplicate
 * rule — catches a race against the sync creating the same game, on
 * whichever writer runs second.
 */
export async function createGame(
  input: CreateGameInput,
): Promise<CreateGameResult> {
  const opponentName = input.opponent?.trim() || input.eventName?.trim() || "";
  if (opponentName.length === 0) {
    throw new EmptyOpponentError();
  }
  if (await gameAlreadyExists(input.teamId, input.date, opponentName)) {
    throw new DuplicateGameError();
  }

  const pin = generatePin();
  const pinHash = hashPin(pin);

  const result = await db.transaction(async (tx) => {
    const [created] = await tx
      .insert(game)
      .values({
        teamId: input.teamId,
        opponent: opponentName,
        date: input.date,
        homeAway: input.homeAway,
        startTime: input.startTime ? input.startTime.trim() : null,
        eventName: input.eventName ? input.eventName.trim() : null,
        teamScore: input.teamScore ?? null,
        opponentScore: input.opponentScore ?? null,
        pinHash,
      })
      .returning({ id: game.id });

    await tx.insert(contributionRecord).values({
      gameId: created!.id,
      contributorName: "admin",
      action: "create",
      resource: created!.id,
      ipAddress: input.ipAddress,
    });

    return { gameId: created!.id, pin };
  });
  safeRevalidatePath("/admin/games");
  return result;
}
