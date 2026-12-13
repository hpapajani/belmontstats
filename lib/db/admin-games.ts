import { and, desc, eq, gt, gte, ilike, inArray, isNull, lte, notInArray, or, sql, type SQL } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { contributionRecord, game, season, team } from "@/schema";
import { generatePin, hashPin } from "@/lib/auth/hash";
import { decryptPin, encryptPin } from "@/lib/auth/pin-crypto";
import { formatSportLabel } from "@/lib/game/labels";
import { normalizeStartTime } from "@/lib/admin/format";
import {
  addDaysIso,
  canEnterStats,
  getEffectiveGameStatus,
  todayIso,
  type GameStatus,
} from "@/lib/game/effective-status";
import {
  AUTO_SYNCED_SPORTS,
  NO_STAT_ENTRY_SPORTS,
  type SportName,
} from "@/config/school.config";
import {
  CodeAlreadyIssuedError,
  DuplicateGameError,
  EmptyOpponentError,
  RecordNotFoundError,
} from "@/lib/errors";
import { safeRevalidatePath } from "@/lib/cache/revalidate";
import { gameAlreadyExists } from "@/lib/scraper/maxpreps-backfill";

/** The four honest crew-code states (plan Q. 15). "not_applicable" = this game never uses a crew code. */
export type CodeState = "none" | "issued" | "revoked" | "not_applicable";

export interface AdminGameRow {
  gameId: string;
  teamId: string;
  /** Plain label, e.g. "Boys Soccer". */
  team: string;
  sport: SportName;
  opponent: string;
  date: string;
  homeAway: "home" | "away";
  /** Status AFTER the date rules (a past scheduled game reads "awaiting_stats"). */
  gameStatus: GameStatus;
  codeState: CodeState;
  /** When a code was issued (ISO text), or null. */
  codeIssuedAt: string | null;
  teamScore: number | null;
  opponentScore: number | null;
  startTime: string | null;
  eventName: string | null;
}

/** Columns every Games query needs, so each query only has to say WHICH rows. */
const rowColumns = {
  gameId: game.id,
  teamId: game.teamId,
  opponent: game.opponent,
  date: game.date,
  homeAway: game.homeAway,
  gameStatus: game.gameStatus,
  pinRevoked: game.pinRevoked,
  pinIssuedAt: game.pinIssuedAt,
  teamScore: game.teamScore,
  opponentScore: game.opponentScore,
  startTime: game.startTime,
  eventName: game.eventName,
  sport: team.sport,
  gender: team.gender,
};

/** One row exactly as the database returns it (spelled out so nullable columns stay nullable). */
interface RawRow {
  gameId: string;
  teamId: string;
  opponent: string;
  date: string;
  homeAway: "home" | "away";
  gameStatus: GameStatus;
  pinRevoked: boolean;
  pinIssuedAt: Date | null;
  teamScore: number | null;
  opponentScore: number | null;
  startTime: string | null;
  eventName: string | null;
  sport: string;
  gender: "boys" | "girls";
}

/** Turns a database row into what the screen needs: plain labels, effective status, honest code state. */
function toAdminRow(r: RawRow): AdminGameRow {
  const sport = r.sport as SportName;
  const effective = getEffectiveGameStatus(r.gameStatus, r.date, sport);
  let codeState: CodeState;
  if (!canEnterStats(effective, sport) && !(effective === "scheduled")) {
    codeState = "not_applicable"; // synced or score-only games never use a crew code
  } else if (AUTO_SYNCED_SPORTS.has(sport) || NO_STAT_ENTRY_SPORTS.has(sport)) {
    codeState = "not_applicable";
  } else if (r.pinRevoked) {
    codeState = "revoked";
  } else {
    codeState = r.pinIssuedAt ? "issued" : "none";
  }
  return {
    gameId: r.gameId,
    teamId: r.teamId,
    team: formatSportLabel(sport, r.gender),
    sport,
    opponent: r.opponent,
    date: r.date,
    homeAway: r.homeAway,
    gameStatus: effective,
    codeState,
    codeIssuedAt: r.pinIssuedAt?.toISOString() ?? null,
    teamScore: r.teamScore,
    opponentScore: r.opponentScore,
    startTime: r.startTime,
    eventName: r.eventName,
  };
}

/** Every live game, oldest first. Kept for tests and small tools; the Games page uses the queries below. */
export async function getAdminGamesList(): Promise<AdminGameRow[]> {
  const rows = await db
    .select(rowColumns)
    .from(game)
    .innerJoin(team, eq(game.teamId, team.id))
    .where(isNull(game.deletedAt))
    .orderBy(game.date);
  return rows.map(toAdminRow);
}

/** How many days each side of today the Needs attention / Upcoming groups look. */
export const ATTENTION_WINDOW_DAYS = 14;
export const ARCHIVE_PAGE_SIZE = 50;

/** "Needs attention" = a played game with no stats in, or a score-only game with no score. */
export function needsAttention(row: AdminGameRow): boolean {
  if (row.gameStatus === "awaiting_stats") return true;
  return row.gameStatus === "final_score_only" && (row.teamScore === null || row.opponentScore === null);
}

export interface GamesOverview {
  today: string;
  todayGames: AdminGameRow[];
  needsAttention: AdminGameRow[];
  upcoming: AdminGameRow[];
  /** The next game after today, used by the "No games today. Next: ..." line. Null if there is none. */
  nextGame: AdminGameRow | null;
}

/**
 * The time-first Games view (plan Q. 5). `now` is a parameter so tests can pretend it is
 * any moment; "today" is always the SCHOOL's calendar day, not UTC.
 */
export async function getGamesOverview(now: Date = new Date()): Promise<GamesOverview> {
  const today = todayIso(now);
  const from = addDaysIso(today, -ATTENTION_WINDOW_DAYS);
  const to = addDaysIso(today, ATTENTION_WINDOW_DAYS);

  const rows = await db
    .select(rowColumns)
    .from(game)
    .innerJoin(team, eq(game.teamId, team.id))
    .where(and(isNull(game.deletedAt), gte(game.date, from), lte(game.date, to)))
    .orderBy(game.date, game.startTime);
  const all = rows.map(toAdminRow);

  const todayGames = all.filter((g) => g.date === today);
  const attention = all.filter((g) => g.date < today && needsAttention(g)).reverse(); // newest first
  const upcoming = all.filter((g) => g.date > today);

  let nextGame: AdminGameRow | null = null;
  if (todayGames.length === 0) {
    nextGame = upcoming[0] ?? null;
    if (!nextGame) {
      const [later] = await db
        .select(rowColumns)
        .from(game)
        .innerJoin(team, eq(game.teamId, team.id))
        .where(and(isNull(game.deletedAt), gt(game.date, to)))
        .orderBy(game.date)
        .limit(1);
      nextGame = later ? toAdminRow(later) : null;
    }
  }
  return { today, todayGames, needsAttention: attention, upcoming, nextGame };
}

export interface ArchiveFilters {
  /** Matches the opponent, event name or team name. */
  search?: string;
  teamId?: string;
  seasonId?: string;
  /** An effective status (the plain-language filter, e.g. "awaiting_stats"). */
  status?: GameStatus;
  /** 1-based page number. */
  page?: number;
}

export interface ArchivePage {
  rows: AdminGameRow[];
  total: number;
  page: number;
  pageSize: number;
}

/** SQL for "this effective status", mirroring getEffectiveGameStatus's rules (which run in code, not SQL). */
function statusCondition(status: GameStatus, today: string): SQL | undefined {
  const auto = [...AUTO_SYNCED_SPORTS];
  const noEntry = [...NO_STAT_ENTRY_SPORTS];
  const pastScheduled = and(eq(game.gameStatus, "scheduled"), lte(game.date, today));
  const sportIn = (list: SportName[]) => (list.length ? inArray(team.sport, list) : sql`false`);
  const sportNotIn = (list: SportName[]) => (list.length ? notInArray(team.sport, list) : sql`true`);
  switch (status) {
    case "scheduled":
      return and(eq(game.gameStatus, "scheduled"), gt(game.date, today));
    case "awaiting_stats":
      return and(pastScheduled, sportNotIn(auto), sportNotIn(noEntry));
    case "no_data_available":
      return or(eq(game.gameStatus, "no_data_available"), and(pastScheduled, sportIn(auto)));
    case "final_score_only":
      return or(eq(game.gameStatus, "final_score_only"), and(pastScheduled, sportIn(noEntry), sportNotIn(auto)));
    default:
      return eq(game.gameStatus, status);
  }
}

/** The searchable, filterable, paged "All games" table (50 per page, newest first). */
export async function getGamesArchive(filters: ArchiveFilters = {}, now: Date = new Date()): Promise<ArchivePage> {
  const today = todayIso(now);
  const page = Math.max(1, Math.floor(filters.page ?? 1));
  const conditions: (SQL | undefined)[] = [isNull(game.deletedAt)];

  const term = filters.search?.trim();
  if (term) {
    // Team names are labels built in code ("Boys Soccer"), so find the teams whose label matches
    // and OR them with a plain-text match on opponent and event name.
    const teams = await db.select({ id: team.id, sport: team.sport, gender: team.gender }).from(team);
    const matching = teams
      .filter((t) => formatSportLabel(t.sport as SportName, t.gender).toLowerCase().includes(term.toLowerCase()))
      .map((t) => t.id);
    const like = `%${term.replace(/[%_\\]/g, (c) => `\\${c}`)}%`;
    conditions.push(
      or(ilike(game.opponent, like), ilike(game.eventName, like), matching.length ? inArray(game.teamId, matching) : undefined),
    );
  }
  if (filters.teamId) conditions.push(eq(game.teamId, filters.teamId));
  if (filters.seasonId) conditions.push(eq(team.seasonId, filters.seasonId));
  if (filters.status) conditions.push(statusCondition(filters.status, today));

  const where = and(...conditions);
  const [countRow] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(game)
    .innerJoin(team, eq(game.teamId, team.id))
    .where(where);
  const rows = await db
    .select(rowColumns)
    .from(game)
    .innerJoin(team, eq(game.teamId, team.id))
    .where(where)
    .orderBy(desc(game.date), desc(game.startTime))
    .limit(ARCHIVE_PAGE_SIZE)
    .offset((page - 1) * ARCHIVE_PAGE_SIZE);

  return { rows: rows.map(toAdminRow), total: countRow?.n ?? 0, page, pageSize: ARCHIVE_PAGE_SIZE };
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
      updates.startTime = normalizeStartTime(input.startTime); // one stored format: 24-hour HH:MM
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

/**
 * Encrypts a code for the admin-only "Show code" button. If PIN_ENCRYPTION_KEY is not set
 * (for example on a machine that has not been configured yet) we do NOT fail the whole
 * action: the code is still hashed and works for logins, it just cannot be shown again,
 * so the admin sees it once in the panel. Production must set the key.
 */
function encryptForStorage(pin: string): string | null {
  try {
    return encryptPin(pin);
  } catch (error) {
    console.error("PIN_ENCRYPTION_KEY is missing or invalid; the code cannot be shown again later", error);
    return null;
  }
}

export interface RevokeAndReissueResult {
  gameId: string;
  newPin: string;
  /** When the new code was issued (ISO text). */
  issuedAt: string;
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
  const issuedAt = new Date();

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
      .set({
        pinHash: newHash,
        pinRevoked: false, // replacing a turned-off code also turns access back on
        pinIssuedAt: issuedAt,
        pinEncrypted: encryptForStorage(newPin),
      })
      .where(eq(game.id, gameId));

    await tx.insert(contributionRecord).values({
      gameId,
      contributorName: "admin",
      action: "revoke",
      resource: gameId,
      ipAddress,
    });

    return { gameId, newPin, issuedAt: issuedAt.toISOString() };
  });
}

/**
 * "Get crew code": issues the FIRST code for a game that has none (pin_issued_at is null).
 * Refuses when a code was already issued, so a stray click can never silently replace a
 * code the crew may already hold; "Replace code" is the separate, confirmed action for that.
 */
export async function issueCrewCode(
  gameId: string,
  ipAddress: string,
): Promise<RevokeAndReissueResult> {
  const [existing] = await db
    .select({ issuedAt: game.pinIssuedAt })
    .from(game)
    .where(and(eq(game.id, gameId), isNull(game.deletedAt)))
    .limit(1);
  if (!existing) {
    throw new RecordNotFoundError("Game");
  }
  if (existing.issuedAt) {
    throw new CodeAlreadyIssuedError();
  }
  // Same write as a replace; the difference is only the guard above.
  const result = await revokeAndReissuePin(gameId, ipAddress);
  safeRevalidatePath("/admin/games");
  return result;
}

export interface ShownCode {
  /** The code, or null when it cannot be shown (never issued, turned off, or issued before codes were stored encrypted). */
  pin: string | null;
  issuedAt: string | null;
  revoked: boolean;
}

/** Admin-only "Show code". Callers MUST check the admin session first. */
export async function getCrewCode(gameId: string): Promise<ShownCode> {
  const [row] = await db
    .select({
      encrypted: game.pinEncrypted,
      issuedAt: game.pinIssuedAt,
      revoked: game.pinRevoked,
    })
    .from(game)
    .where(and(eq(game.id, gameId), isNull(game.deletedAt)))
    .limit(1);
  if (!row) {
    throw new RecordNotFoundError("Game");
  }
  let pin: string | null = null;
  if (row.encrypted && !row.revoked) {
    try {
      pin = decryptPin(row.encrypted);
    } catch (error) {
      // Wrong or missing key: treat as "cannot be shown" and tell the admin to replace it.
      console.error("could not decrypt crew code", error);
    }
  }
  return { pin, issuedAt: row.issuedAt?.toISOString() ?? null, revoked: row.revoked };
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
        startTime: normalizeStartTime(input.startTime), // one stored format: 24-hour HH:MM
        eventName: input.eventName ? input.eventName.trim() : null,
        teamScore: input.teamScore ?? null,
        opponentScore: input.opponentScore ?? null,
        pinHash,
        // The Add game flow issues a code right away, so it is viewable and the badge is honest.
        pinIssuedAt: new Date(),
        pinEncrypted: encryptForStorage(pin),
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

export interface ArchiveFilterOptions {
  teams: { teamId: string; label: string; seasonId: string; seasonLabel: string }[];
  seasons: { seasonId: string; label: string }[];
}

/** Choices for the Team and Season dropdowns (every team and season, including past ones). */
export async function getArchiveFilterOptions(): Promise<ArchiveFilterOptions> {
  const rows = await db
    .select({
      teamId: team.id,
      sport: team.sport,
      gender: team.gender,
      seasonId: season.id,
      seasonLabel: season.label,
      seasonStart: season.startDate,
    })
    .from(team)
    .innerJoin(season, eq(team.seasonId, season.id))
    .orderBy(desc(season.startDate), team.sport, team.gender);
  const seasons = new Map<string, string>();
  for (const r of rows) seasons.set(r.seasonId, r.seasonLabel);
  return {
    teams: rows.map((r) => ({
      teamId: r.teamId,
      label: formatSportLabel(r.sport as SportName, r.gender),
      seasonId: r.seasonId,
      seasonLabel: r.seasonLabel,
    })),
    seasons: [...seasons].map(([seasonId, label]) => ({ seasonId, label })),
  };
}
