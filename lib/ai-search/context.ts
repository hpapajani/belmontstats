import { and, inArray, isNull } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { game, team } from "@/schema";
import { getCurrentTeamIds } from "@/lib/db/current-teams";
import { formatSportLabel } from "@/lib/game/labels";
import type { Gender, SportName } from "@/config/school.config";

/**
 * Builds a COMPACT season-summary fallback in 2 batch SQL queries
 * (instead of 75+ sequential per-team schedule queries).
 * Cached by lib/ai-search/cache.ts — only called on a cache miss.
 */
export async function buildFallbackSummary(): Promise<string> {
  const currentTeamIds = Array.from(await getCurrentTeamIds());
  if (currentTeamIds.length === 0) {
    return "No teams or games are recorded yet this season.";
  }

  const [teams, games] = await Promise.all([
    db
      .select({
        id: team.id,
        sport: team.sport,
        gender: team.gender,
      })
      .from(team)
      .where(inArray(team.id, currentTeamIds)),
    db
      .select({
        teamId: game.teamId,
        teamScore: game.teamScore,
        opponentScore: game.opponentScore,
      })
      .from(game)
      .where(and(inArray(game.teamId, currentTeamIds), isNull(game.deletedAt))),
  ]);

  const gamesByTeam = new Map<
    string,
    Array<{ teamScore: number | null; opponentScore: number | null }>
  >();
  for (const g of games) {
    const list = gamesByTeam.get(g.teamId) ?? [];
    list.push(g);
    gamesByTeam.set(g.teamId, list);
  }

  const lines: string[] = [];
  for (const t of teams) {
    const teamGames = gamesByTeam.get(t.id) ?? [];
    const played = teamGames.filter(
      (g) => g.teamScore !== null && g.opponentScore !== null,
    );
    const wins = played.filter((g) => g.teamScore! > g.opponentScore!).length;
    const losses = played.filter((g) => g.teamScore! < g.opponentScore!).length;
    const ties = played.length - wins - losses;
    lines.push(
      `${formatSportLabel(t.sport as SportName, t.gender as Gender)}: ${wins}-${losses}${ties > 0 ? `-${ties}` : ""} (${played.length} of ${teamGames.length} games played)`,
    );
  }

  return lines.length > 0
    ? `Season summary (all teams):\n${lines.join("\n")}`
    : "No teams or games are recorded yet this season.";
}
