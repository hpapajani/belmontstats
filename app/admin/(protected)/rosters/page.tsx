import Link from "next/link";
import { schoolConfig } from "@/config/school.config";
import { getAllTeams } from "@/lib/db/public-reads";
import { getRosterDashboard, getTeamRosterForAdmin } from "@/lib/db/roster-admin";
import { formatSportLabel } from "@/lib/game/labels";
import { AddTeamForm } from "./add-team-form";
import { RosterEntryPanel } from "./roster-entry-panel";
import { RosterEntryRow } from "./roster-entry-row";
import { RosterDashboardSection } from "./roster-dashboard";

export const dynamic = "force-dynamic";

/**
 * Admin roster entry (T021/T029/T032/T035/T038, FR-007, FR-019, FR-021,
 * FR-022, FR-023, FR-041): team picker, one-at-a-time + bulk-paste entry
 * (with search/reuse), season/team creation, and the roster-completion
 * dashboard, all on this one screen (per contracts/roster-admin.md and
 * `docs/v2/v2-design.md`'s "4 capabilities, 2 routes" framing).
 */
export default async function RostersPage({
  searchParams,
}: {
  searchParams: Promise<{ teamId?: string }>;
}) {
  const { teamId } = await searchParams;
  const [teams, dashboard] = await Promise.all([
    getAllTeams(),
    getRosterDashboard(),
  ]);
  const selectedTeam = teamId ? teams.find((t) => t.teamId === teamId) : null;
  const roster = selectedTeam ? await getTeamRosterForAdmin(selectedTeam.teamId) : [];

  return (
    <>
      <h1 className="athletic-title text-2xl font-bold text-navy">Rosters</h1>

      <RosterDashboardSection dashboard={dashboard} />

      <section className="rounded-2xl border border-gray-100 bg-white p-6 shadow-sm">
        <h2 className="font-display text-sm font-semibold tracking-wider text-navy uppercase">
          Add a team
        </h2>
        <div className="mt-3">
          <AddTeamForm sports={schoolConfig.sports} />
        </div>
      </section>

      <section className="rounded-2xl border border-gray-100 bg-white p-6 shadow-sm">
        <h2 className="font-display text-sm font-semibold tracking-wider text-navy uppercase">
          Choose a team
        </h2>
        <ul className="mt-3 flex flex-wrap gap-2">
          {teams.map((t) => (
            <li key={t.teamId}>
              <Link
                href={`/admin/rosters?teamId=${t.teamId}`}
                className={`font-display inline-block rounded-full px-3 py-1.5 text-xs font-semibold tracking-wide uppercase transition ${
                  t.teamId === teamId
                    ? "bg-maroon text-white"
                    : "bg-surface-muted text-navy hover:bg-gray-200"
                }`}
              >
                {formatSportLabel(t.sport, t.gender)} ({t.seasonLabel})
              </Link>
            </li>
          ))}
        </ul>
      </section>

      {selectedTeam && (
        <>
          <section className="rounded-2xl border border-gray-100 bg-white p-6 shadow-sm">
            <h2 className="font-display text-sm font-semibold tracking-wider text-navy uppercase">
              Add athletes: {formatSportLabel(selectedTeam.sport, selectedTeam.gender)}
            </h2>
            <div className="mt-3">
              <RosterEntryPanel teamId={selectedTeam.teamId} />
            </div>
          </section>

          <section className="rounded-2xl border border-gray-100 bg-white p-6 shadow-sm">
            <h2 className="font-display text-sm font-semibold tracking-wider text-navy uppercase">
              Current roster ({roster.length})
            </h2>
            {roster.length === 0 ? (
              <p className="mt-3 text-gray-500">No athletes added yet.</p>
            ) : (
              <ul className="mt-3 divide-y divide-gray-100">
                {roster.map((entry) => (
                  <RosterEntryRow
                    key={entry.athleteId}
                    teamId={selectedTeam.teamId}
                    entry={entry}
                  />
                ))}
              </ul>
            )}
          </section>
        </>
      )}
    </>
  );
}
