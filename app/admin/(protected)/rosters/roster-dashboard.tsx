import Link from "next/link";
import type { RosterDashboard } from "@/lib/db/roster-admin";

/**
 * Roster-completion dashboard (T038, FR-023 AMENDED): "Needs a roster"/
 * "Started" grouped team pills; positive confirmation copy when nothing
 * needs attention (CEO review Section 11A). Each pill is clickable,
 * jumping directly into that team's roster-entry form pre-selected.
 */
export function RosterDashboardSection({
  dashboard,
}: {
  dashboard: RosterDashboard;
}) {
  return (
    <section className="rounded-2xl border border-gray-100 bg-white p-6 shadow-sm">
      <h2 className="font-display text-sm font-semibold tracking-wider text-navy uppercase">
        Roster completion
      </h2>

      {dashboard.needsRoster.length === 0 ? (
        <p className="mt-3 font-semibold text-green-700">
          All teams have rosters. Nothing needs attention.
        </p>
      ) : (
        <div className="mt-3">
          <h3 className="text-xs font-semibold tracking-wide text-gray-500 uppercase">
            Needs a roster
          </h3>
          <ul className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
            {dashboard.needsRoster.map((t) => (
              <li key={t.teamId}>
                <Link
                  href={`/admin/rosters?teamId=${t.teamId}`}
                  className="block rounded-full bg-amber-50 px-3 py-1.5 text-center text-xs font-semibold text-amber-800 transition hover:bg-amber-100"
                >
                  {t.label}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}

      {dashboard.started.length > 0 && (
        <div className="mt-4">
          <h3 className="text-xs font-semibold tracking-wide text-gray-500 uppercase">
            Started
          </h3>
          <ul className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
            {dashboard.started.map((t) => (
              <li key={t.teamId}>
                <Link
                  href={`/admin/rosters?teamId=${t.teamId}`}
                  // FR-011 (003-v3-roadmap/design-overhaul): reopened —
                  // was flat by omission (bg-surface-muted with no
                  // border/fill), not a deliberate low-emphasis choice.
                  // Reuses status-pill-tier.ts's existing "informational"
                  // gray-outline treatment (already verified WCAG AA) —
                  // an intentional low-emphasis style, not silence.
                  className="block rounded-full border border-gray-400 bg-white px-3 py-1.5 text-center text-xs font-semibold text-gray-700 transition hover:bg-gray-50"
                >
                  {t.label} ({t.count})
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
