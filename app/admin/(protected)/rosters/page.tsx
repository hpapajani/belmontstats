import type { Metadata } from "next";
import { getAllTeams } from "@/lib/db/public-reads";
import { getRosterDashboard } from "@/lib/db/roster-admin";
import { formatSportLabel } from "@/lib/game/labels";
import { schoolConfig } from "@/config/school.config";
import { buildTeamChoices } from "@/lib/admin/team-choices";
import { RosterWorkspace, type RosterTeam } from "./roster-workspace";

export const metadata: Metadata = { title: "Rosters · Admin" };
export const dynamic = "force-dynamic";

/**
 * Rosters: a two-pane workspace (team list on the left, roster editor on the right). The server
 * only loads the team list with each team's athlete count; the roster itself is fetched by the
 * browser when you click a team, so switching teams never reloads the page.
 */
export default async function RostersPage({ searchParams }: { searchParams: Promise<{ teamId?: string }> }) {
  const { teamId } = await searchParams;
  const [teams, dashboard] = await Promise.all([getAllTeams(), getRosterDashboard()]);
  const counts = new Map([...dashboard.needsRoster, ...dashboard.started].map((t) => [t.teamId, t.count]));
  const rosterTeams: RosterTeam[] = teams.map((t) => ({
    teamId: t.teamId,
    label: formatSportLabel(t.sport, t.gender),
    seasonLabel: t.seasonLabel,
    count: counts.get(t.teamId) ?? 0,
  }));
  return <RosterWorkspace teams={rosterTeams} initialTeamId={teamId ?? null} teamChoices={buildTeamChoices(schoolConfig.sports)} />;
}
