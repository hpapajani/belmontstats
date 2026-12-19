import { asc, eq, inArray } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { athlete, athleteNickname, contributionRecord, game, rosterEntry, team } from "@/schema";
import { EmptyNameError, InvalidImageError, InvalidMergeError, RecordNotFoundError } from "@/lib/errors";
import { safeRevalidatePath } from "@/lib/cache/revalidate";
import { formatSportLabel } from "@/lib/game/labels";
import type { SportName } from "@/config/school.config";
import { levenshteinDistance, normalizeName } from "@/lib/db/backfill-review";
import { validateClassYear } from "@/lib/db/roster-admin";
import { STAT_TABLES } from "@/lib/db/athlete-tables";
import { deleteImages } from "@/lib/storage";

/**
 * Admin service for the /admin/athletes/[id] page: read one athlete, edit them,
 * manage nicknames and photos, and find likely duplicates. (Merging lives in
 * athlete-merge.ts.) Same style as roster-admin.ts: plain async functions
 * that talk to the database and throw typed errors from lib/errors.
 */

// ------------------------------------------------------------------ read

export interface AthleteTeamLine {
  teamId: string;
  label: string;
  jerseyNumber: number | null;
  gamesWithStats: number;
  statRows: number;
}

export interface AthleteDetail {
  id: string;
  firstName: string;
  lastName: string;
  classYear: number | null;
  isHidden: boolean;
  avatarUrl: string | null;
  bannerDesktopUrl: string | null;
  bannerMobileUrl: string | null;
  nicknames: string[];
  teams: AthleteTeamLine[];
}

export async function getAthleteDetail(athleteId: string): Promise<AthleteDetail | null> {
  const [a] = await db.select().from(athlete).where(eq(athlete.id, athleteId)).limit(1);
  if (!a) return null;

  const nicks = await db.select().from(athleteNickname).where(eq(athleteNickname.athleteId, a.id)).orderBy(asc(athleteNickname.position));
  const spots = await db
    .select({ teamId: team.id, sport: team.sport, gender: team.gender, jerseyNumber: rosterEntry.jerseyNumber })
    .from(rosterEntry)
    .innerJoin(team, eq(rosterEntry.teamId, team.id))
    .where(eq(rosterEntry.athleteId, a.id));

  // Count this athlete's stat rows per team: collect game ids from every stat table, then look up each game's team.
  const gameIds: string[] = [];
  for (const info of STAT_TABLES) {
    const rows = (await db.select({ gameId: info.table.gameId }).from(info.table).where(eq(info.table.athleteId, a.id))) as { gameId: string }[];
    gameIds.push(...rows.map((r) => r.gameId));
  }
  const gameTeam = new Map<string, string>();
  if (gameIds.length > 0) {
    const games = await db.select({ id: game.id, teamId: game.teamId }).from(game).where(inArray(game.id, [...new Set(gameIds)]));
    for (const g of games) gameTeam.set(g.id, g.teamId);
  }
  const perTeam = new Map<string, { games: Set<string>; rows: number }>();
  for (const gid of gameIds) {
    const t = gameTeam.get(gid);
    if (!t) continue;
    const entry = perTeam.get(t) ?? { games: new Set<string>(), rows: 0 };
    entry.games.add(gid);
    entry.rows += 1;
    perTeam.set(t, entry);
  }

  return {
    id: a.id,
    firstName: a.firstName,
    lastName: a.lastName,
    classYear: a.classYear,
    isHidden: a.isHidden,
    avatarUrl: a.avatarUrl,
    bannerDesktopUrl: a.bannerDesktopUrl,
    bannerMobileUrl: a.bannerMobileUrl,
    nicknames: nicks.map((n) => n.nickname),
    teams: spots.map((s) => ({
      teamId: s.teamId,
      label: formatSportLabel(s.sport as SportName, s.gender),
      jerseyNumber: s.jerseyNumber,
      gamesWithStats: perTeam.get(s.teamId)?.games.size ?? 0,
      statRows: perTeam.get(s.teamId)?.rows ?? 0,
    })),
  };
}

// ------------------------------------------------------------------ edit

export const MAX_NICKNAMES = 10;
export const MAX_NICKNAME_LENGTH = 30;

export interface EditAthleteInput {
  athleteId: string;
  firstName?: string;
  lastName?: string;
  classYear?: number;
  isHidden?: boolean;
  /** Replaces the whole nickname list (order kept). */
  nicknames?: string[];
  ipAddress: string;
}

/** Saves the Profile section + nickname list in one transaction. Only fields that are present change. */
export async function editAthlete(input: EditAthleteInput): Promise<void> {
  const updates: Partial<typeof athlete.$inferInsert> = {};
  if (input.firstName !== undefined) {
    if (input.firstName.trim() === "") throw new EmptyNameError();
    updates.firstName = input.firstName.trim();
  }
  if (input.lastName !== undefined) {
    if (input.lastName.trim() === "") throw new EmptyNameError();
    updates.lastName = input.lastName.trim();
  }
  if (input.classYear !== undefined) {
    validateClassYear(input.classYear);
    updates.classYear = input.classYear;
  }
  if (input.isHidden !== undefined) updates.isHidden = input.isHidden;

  let cleanNicks: string[] | undefined;
  if (input.nicknames !== undefined) {
    cleanNicks = input.nicknames.map((n) => n.trim()).filter((n) => n !== "");
    if (cleanNicks.length > MAX_NICKNAMES) throw new InvalidMergeError(`At most ${MAX_NICKNAMES} nicknames`);
    if (cleanNicks.some((n) => n.length > MAX_NICKNAME_LENGTH)) throw new InvalidMergeError(`Nicknames are at most ${MAX_NICKNAME_LENGTH} characters`);
  }

  await db.transaction(async (tx) => {
    const [existing] = await tx.select({ id: athlete.id }).from(athlete).where(eq(athlete.id, input.athleteId)).limit(1);
    if (!existing) throw new RecordNotFoundError("Athlete");
    if (Object.keys(updates).length > 0) {
      await tx.update(athlete).set(updates).where(eq(athlete.id, input.athleteId));
    }
    if (cleanNicks) {
      await tx.delete(athleteNickname).where(eq(athleteNickname.athleteId, input.athleteId));
      if (cleanNicks.length > 0) {
        await tx.insert(athleteNickname).values(cleanNicks.map((nickname, position) => ({ athleteId: input.athleteId, nickname, position })));
      }
    }
    await tx.insert(contributionRecord).values({
      gameId: null,
      contributorName: "admin",
      action: "edit",
      resource: `athlete:${input.athleteId}`,
      ipAddress: input.ipAddress,
    });
  });
  revalidateAthletePages(input.athleteId);
}

function revalidateAthletePages(athleteId: string): void {
  safeRevalidatePath(`/athlete/${athleteId}`);
  safeRevalidatePath("/alumni");
}

// ------------------------------------------------------------------ photos

/** Largest file the server accepts. The browser shrinks photos first, so real files are far smaller. */
export const MAX_IMAGE_BYTES = 1_500_000;

/** A WebP file starts with "RIFF", 4 size bytes, then "WEBP". Checking this stops other file types sneaking in. */
export function assertWebp(bytes: Uint8Array): void {
  if (bytes.length > MAX_IMAGE_BYTES) throw new InvalidImageError("That photo is too large (limit 1.5 MB)");
  const text = (from: number, to: number) => String.fromCharCode(...bytes.slice(from, to));
  if (bytes.length < 12 || text(0, 4) !== "RIFF" || text(8, 12) !== "WEBP") {
    throw new InvalidImageError("Upload a WebP photo (the editor converts it for you)");
  }
}

export type PhotoSet =
  | { kind: "avatar"; avatarUrl: string | null }
  | { kind: "banner"; bannerDesktopUrl: string | null; bannerMobileUrl: string | null };

/** Saves new photo URLs and deletes the replaced files from Vercel Blob (best effort). */
export async function setAthletePhotos(athleteId: string, photos: PhotoSet, ipAddress: string): Promise<void> {
  const old = await db.transaction(async (tx) => {
    const [a] = await tx.select().from(athlete).where(eq(athlete.id, athleteId)).limit(1);
    if (!a) throw new RecordNotFoundError("Athlete");
    if (photos.kind === "avatar") {
      await tx.update(athlete).set({ avatarUrl: photos.avatarUrl }).where(eq(athlete.id, athleteId));
    } else {
      await tx.update(athlete).set({ bannerDesktopUrl: photos.bannerDesktopUrl, bannerMobileUrl: photos.bannerMobileUrl }).where(eq(athlete.id, athleteId));
    }
    await tx.insert(contributionRecord).values({
      gameId: null,
      contributorName: "admin",
      action: "edit",
      resource: `athlete:${athleteId}:photo-${photos.kind}`,
      ipAddress,
    });
    return photos.kind === "avatar" ? [a.avatarUrl] : [a.bannerDesktopUrl, a.bannerMobileUrl];
  });
  await deleteImages(old).catch(() => undefined); // a failed cleanup must never fail the save
  revalidateAthletePages(athleteId);
}

// ------------------------------------------------------------------ duplicates

export interface DuplicateCandidate {
  athleteId: string;
  firstName: string;
  lastName: string;
  classYear: number | null;
  teams: string[];
  /** How many letters differ between the two names (0 = identical). */
  distance: number;
}

/** Two names are "close" when a few letters differ. Short names need a stricter match to avoid false alarms. */
export function namesAreClose(a: string, b: string): number | null {
  const x = normalizeName(a);
  const y = normalizeName(b);
  const distance = levenshteinDistance(x, y);
  const limit = Math.min(x.length, y.length) >= 6 ? 2 : 1;
  return distance <= limit ? distance : null;
}

/**
 * Athletes whose names are close to this one's and whose class year matches
 * (or one of them has none). Cheap: the whole school is only a few hundred athletes.
 */
export async function findLikelyDuplicates(athleteId: string): Promise<DuplicateCandidate[]> {
  const [me] = await db.select().from(athlete).where(eq(athlete.id, athleteId)).limit(1);
  if (!me) throw new RecordNotFoundError("Athlete");
  const others = await db.select().from(athlete);
  const close = others
    .filter((o) => o.id !== me.id)
    .filter((o) => me.classYear === null || o.classYear === null || me.classYear === o.classYear)
    .map((o) => ({ o, distance: namesAreClose(`${me.firstName} ${me.lastName}`, `${o.firstName} ${o.lastName}`) }))
    .filter((x): x is { o: typeof x.o; distance: number } => x.distance !== null);
  if (close.length === 0) return [];

  const spots = await db
    .select({ athleteId: rosterEntry.athleteId, sport: team.sport, gender: team.gender })
    .from(rosterEntry)
    .innerJoin(team, eq(rosterEntry.teamId, team.id))
    .where(inArray(rosterEntry.athleteId, close.map((c) => c.o.id)));
  return close
    .map(({ o, distance }) => ({
      athleteId: o.id,
      firstName: o.firstName,
      lastName: o.lastName,
      classYear: o.classYear,
      teams: spots.filter((s) => s.athleteId === o.id).map((s) => formatSportLabel(s.sport as SportName, s.gender)),
      distance,
    }))
    .sort((a, b) => a.distance - b.distance);
}

/** For the "merge into..." search box: athletes whose name contains the text (max 10). */
export async function searchAthletesByName(text: string, excludeId: string) {
  const needle = normalizeName(text);
  if (needle.length < 2) return [];
  const all = await db.select().from(athlete);
  return all
    .filter((a) => a.id !== excludeId && normalizeName(`${a.firstName} ${a.lastName}`).includes(needle))
    .slice(0, 10)
    .map((a) => ({ athleteId: a.id, name: `${a.firstName} ${a.lastName}`, classYear: a.classYear }));
}
