import { desc, eq } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { season, team } from "@/schema";

/**
 * A Team belongs to exactly one Season (schema/team.ts's
 * `unique(sport, gender, seasonId)`), so every season a sport/gender has
 * ever had gets its own Team row — including seasons that have already
 * ended. Public/admin surfaces that mean "the team right now" (Teams
 * listing, structured search, the AI search fallback context, the admin
 * roster dashboard) need exactly one row per (sport, gender): the one
 * belonging to its most recently *started* season, same tie-break
 * `lib/scraper/sync.ts`'s `resolveTeamIdForDate` already uses. Without
 * this, every sport/gender with more than one season's Team row (which is
 * now all of them, after 2025-26 and 2026-27 were both seeded) shows up
 * twice — the "duplicates all over the site" bug.
 *
 * `getTeamSeasonHistory`/the season switcher are the deliberate exception:
 * they exist specifically to show every season, so they don't use this.
 */
export async function getCurrentTeamIds(): Promise<Set<string>> {
  const rows = await db
    .selectDistinctOn([team.sport, team.gender], { teamId: team.id })
    .from(team)
    .innerJoin(season, eq(team.seasonId, season.id))
    .orderBy(team.sport, team.gender, desc(season.startDate));
  return new Set(rows.map((r) => r.teamId));
}
