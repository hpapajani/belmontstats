import { and, eq, inArray, isNull } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { athlete, game, team } from "@/schema";
import { ROUTER_SHAPES, type ContextEntry, type Shape } from "./types";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const MAX_CONTEXT_ENTRIES = 3;
export const MAX_IDS_PER_ENTRY = 5;

/** Shape-only check of what the browser sent: never trusts types, lengths or ids. Pure. */
export function shapeContext(raw: unknown): ContextEntry[] {
  if (!Array.isArray(raw)) return [];
  const out: ContextEntry[] = [];
  for (const item of raw.slice(0, MAX_CONTEXT_ENTRIES)) {
    if (typeof item !== "object" || item === null) continue;
    const o = item as Record<string, unknown>;
    if (typeof o.shape !== "string" || !ROUTER_SHAPES.includes(o.shape as Shape)) continue;
    const entry: ContextEntry = { shape: o.shape as Shape };
    if (typeof o.teamId === "string" && UUID.test(o.teamId)) entry.teamId = o.teamId;
    if (typeof o.gameId === "string" && UUID.test(o.gameId)) entry.gameId = o.gameId;
    if (Array.isArray(o.athleteIds)) {
      entry.athleteIds = o.athleteIds.filter((x): x is string => typeof x === "string" && UUID.test(x)).slice(0, MAX_IDS_PER_ENTRY);
    }
    out.push(entry);
  }
  return out;
}

/**
 * Verifies every id against the database and drops any that don't exist (the
 * same idea as `isValidSourceUrl`). A malformed or edited context ends up empty,
 * so the question is simply treated as having no context.
 */
export async function sanitizeContext(raw: unknown): Promise<ContextEntry[]> {
  const shaped = shapeContext(raw);
  if (shaped.length === 0) return [];
  const teamIds = [...new Set(shaped.flatMap((e) => (e.teamId ? [e.teamId] : [])))];
  const athleteIds = [...new Set(shaped.flatMap((e) => e.athleteIds ?? []))];
  const gameIds = [...new Set(shaped.flatMap((e) => (e.gameId ? [e.gameId] : [])))];
  const [teams, athletes, games] = await Promise.all([
    teamIds.length ? db.select({ id: team.id }).from(team).where(inArray(team.id, teamIds)) : Promise.resolve([]),
    athleteIds.length ? db.select({ id: athlete.id }).from(athlete).where(and(inArray(athlete.id, athleteIds), eq(athlete.isHidden, false))) : Promise.resolve([]),
    gameIds.length ? db.select({ id: game.id }).from(game).where(and(inArray(game.id, gameIds), isNull(game.deletedAt))) : Promise.resolve([]),
  ]);
  const okTeams = new Set(teams.map((r) => r.id));
  const okAthletes = new Set(athletes.map((r) => r.id));
  const okGames = new Set(games.map((r) => r.id));
  return shaped
    .map((e) => {
      const clean: ContextEntry = { shape: e.shape };
      if (e.teamId && okTeams.has(e.teamId)) clean.teamId = e.teamId;
      if (e.gameId && okGames.has(e.gameId)) clean.gameId = e.gameId;
      const ids = (e.athleteIds ?? []).filter((id) => okAthletes.has(id));
      if (ids.length) clean.athleteIds = ids;
      return clean;
    })
    .filter((e) => e.teamId || e.gameId || e.athleteIds);
}

/** Stable text form of a context, for cache keys. */
export function contextSignature(ctx: ContextEntry[]): string {
  return ctx.map((c) => `${c.shape}:${c.teamId ?? ""}:${(c.athleteIds ?? []).join(",")}`).join("|");
}
