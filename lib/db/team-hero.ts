import { eq, and, ne, or, sql } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { season, team } from "@/schema";
import { RecordNotFoundError } from "@/lib/errors";
import { safeRevalidatePath } from "@/lib/cache/revalidate";
import { deleteImages } from "@/lib/storage";
import { resolveTeamHero, type ResolvedTeamHero, type TeamHeroCandidate } from "@/lib/ui/team-hero";

/**
 * Team hero images (the big banner at the top of a team page). One hero is stored PER SEASON-TEAM
 * (a team row = one sport + gender + season). A season with no hero of its own borrows the nearest
 * one (see lib/ui/team-hero.ts). Admin editor functions and the public page's lookup live here.
 */

/** All seasons of one program (same sport and gender), as the inheritance code wants them. */
async function candidatesFor(sport: string, gender: "boys" | "girls"): Promise<TeamHeroCandidate[]> {
  const rows = await db
    .select({
      seasonId: team.seasonId,
      seasonLabel: season.label,
      seasonStart: season.startDate,
      heroDesktopUrl: team.heroDesktopUrl,
      heroMobileUrl: team.heroMobileUrl,
    })
    .from(team)
    .innerJoin(season, eq(team.seasonId, season.id))
    .where(and(eq(team.sport, sport), eq(team.gender, gender)));
  return rows;
}

/** Public team page: the hero to draw for this season-team (own, borrowed, or the built-in default). */
export async function getResolvedTeamHero(sport: string, gender: string, seasonId: string): Promise<ResolvedTeamHero> {
  if (gender !== "boys" && gender !== "girls") return resolveTeamHero(sport, gender, seasonId, []);
  return resolveTeamHero(sport, gender, seasonId, await candidatesFor(sport, gender));
}

/** Same as getResolvedTeamHero, starting from just the season-team's id (what the public team page has). */
export async function getResolvedTeamHeroByTeamId(teamId: string): Promise<ResolvedTeamHero | null> {
  const [row] = await db.select({ sport: team.sport, gender: team.gender, seasonId: team.seasonId }).from(team).where(eq(team.id, teamId)).limit(1);
  return row ? getResolvedTeamHero(row.sport, row.gender, row.seasonId) : null;
}

export interface TeamHeroEditorData {
  teamId: string;
  sport: string;
  gender: "boys" | "girls";
  seasonId: string;
  seasonLabel: string;
  /** What visitors see right now (own image, a borrowed one, or the default). */
  resolved: ResolvedTeamHero;
  /** Does THIS season have its own hero? */
  hasOwn: boolean;
  /** How many OTHER seasons of this program have a hero of their own (used to warn before "all seasons"). */
  otherSeasonsWithHero: number;
  /** All season-team ids of this program, so the page can refresh each one. */
  programTeamIds: string[];
}

export async function getTeamHeroEditorData(teamId: string): Promise<TeamHeroEditorData | null> {
  const [row] = await db
    .select({ id: team.id, sport: team.sport, gender: team.gender, seasonId: team.seasonId, seasonLabel: season.label, desktop: team.heroDesktopUrl })
    .from(team)
    .innerJoin(season, eq(team.seasonId, season.id))
    .where(eq(team.id, teamId))
    .limit(1);
  if (!row) return null;
  const candidates = await candidatesFor(row.sport, row.gender);
  const siblings = await db.select({ id: team.id }).from(team).where(and(eq(team.sport, row.sport), eq(team.gender, row.gender)));
  return {
    teamId: row.id,
    sport: row.sport,
    gender: row.gender,
    seasonId: row.seasonId,
    seasonLabel: row.seasonLabel,
    resolved: resolveTeamHero(row.sport, row.gender, row.seasonId, candidates),
    hasOwn: Boolean(row.desktop),
    otherSeasonsWithHero: candidates.filter((c) => c.seasonId !== row.seasonId && c.heroDesktopUrl).length,
    programTeamIds: siblings.map((s) => s.id),
  };
}

/** Deletes Blob files that no team row uses any more (a hero can be shared by several seasons). */
async function deleteUnusedImages(urls: Array<string | null>): Promise<void> {
  const unique = [...new Set(urls.filter((u): u is string => Boolean(u)))];
  const unused: string[] = [];
  for (const url of unique) {
    const [used] = await db
      .select({ n: sql<number>`count(*)::int` })
      .from(team)
      .where(or(eq(team.heroDesktopUrl, url), eq(team.heroMobileUrl, url)));
    if (!used || used.n === 0) unused.push(url);
  }
  await deleteImages(unused).catch(() => undefined); // a failed cleanup must never fail the save
}

function refresh(ids: string[]): void {
  for (const id of ids) safeRevalidatePath(`/team/${id}`);
  safeRevalidatePath("/teams");
}

/** Sets (or, with null, removes) this season's own hero. Returns nothing; throws if the team is gone. */
export async function setTeamHero(teamId: string, hero: { desktopUrl: string; mobileUrl: string } | null): Promise<void> {
  const [before] = await db.select({ d: team.heroDesktopUrl, m: team.heroMobileUrl }).from(team).where(eq(team.id, teamId)).limit(1);
  if (!before) throw new RecordNotFoundError("Team");
  await db
    .update(team)
    .set({ heroDesktopUrl: hero?.desktopUrl ?? null, heroMobileUrl: hero?.mobileUrl ?? null })
    .where(eq(team.id, teamId));
  await deleteUnusedImages([before.d, before.m]);
  refresh([teamId]);
}

/**
 * "Use this for all seasons": copies this season's own hero onto every other season of the program,
 * replacing any hero they had. All seasons then share the same two files.
 */
export async function applyHeroToAllSeasons(teamId: string): Promise<{ changed: number }> {
  const [row] = await db
    .select({ sport: team.sport, gender: team.gender, d: team.heroDesktopUrl, m: team.heroMobileUrl })
    .from(team)
    .where(eq(team.id, teamId))
    .limit(1);
  if (!row) throw new RecordNotFoundError("Team");
  if (!row.d) throw new RecordNotFoundError("This season's hero");
  const others = await db
    .select({ id: team.id, d: team.heroDesktopUrl, m: team.heroMobileUrl })
    .from(team)
    .where(and(eq(team.sport, row.sport), eq(team.gender, row.gender), ne(team.id, teamId)));
  for (const o of others) {
    await db.update(team).set({ heroDesktopUrl: row.d, heroMobileUrl: row.m }).where(eq(team.id, o.id));
  }
  await deleteUnusedImages(others.flatMap((o) => [o.d, o.m]));
  refresh(others.map((o) => o.id));
  return { changed: others.length };
}
