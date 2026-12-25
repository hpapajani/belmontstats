import { formatSportLabel as formatTeamTitle } from "@/lib/game/labels";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getTeamSchedule, getTeamSeasonHistory } from "@/lib/db/public-reads";
import { formatSportLabel } from "@/lib/game/labels";
import { SportIconBadge } from "@/components/sport-icon-badge";
import { CoverageNote } from "@/components/coverage-note";

export const revalidate = 300;

/**
 * 003-v3-roadmap/design-overhaul User Story 4: season-by-season record
 * for one program across years, distinct from the athlete career
 * profile (this is program-level). Uses `getTeamSeasonHistory()`, the
 * same cross-season query the team page's season dropdown uses.
 */
export async function generateMetadata({
  params,
}: {
  params: Promise<{ teamId: string }>;
}): Promise<Metadata> {
  const { teamId } = await params;
  const data = await getTeamSchedule(teamId).catch(() => null);
  return { title: data ? `${formatTeamTitle(data.sport, data.gender)} history` : "Program history" };
}

export default async function ProgramHistoryPage({
  params,
}: {
  params: Promise<{ teamId: string }>;
}) {
  const { teamId } = await params;
  const current = await getTeamSchedule(teamId);
  if (!current) {
    notFound();
  }

  const history = await getTeamSeasonHistory(current.sport, current.gender);

  return (
    <main className="grid gap-3.5">
      <div className="flex items-center gap-3 px-1">
        <SportIconBadge sport={current.sport} gender={current.gender} />
        <h1 className="text-xl font-bold tracking-tight md:text-2xl">
          {formatSportLabel(current.sport, current.gender)}: Program History
        </h1>
      </div>

      <section className="rounded-panel bg-panel px-4 pt-3.5 pb-3">
        {history.length <= 2 ? (
          <p className="text-muted">
            Building history. Check back as more seasons are recorded.
          </p>
        ) : null}
        {history.length === 0 ? null : (
          <ul className="mt-1">
            {history.map((h) => (
              <li
                key={h.teamId}
                className="flex min-h-12 items-center justify-between gap-3 border-t border-line py-2 first:border-t-0"
              >
                <Link
                  href={`/team/${h.teamId}`}
                  className="font-semibold text-link hover:underline"
                >
                  {h.seasonLabel}
                </Link>
                <span className="text-lg font-extrabold tabular-nums">
                  {h.wins}-{h.losses}
                  {h.ties > 0 ? `-${h.ties}` : ""}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
      {/* Legal audit T1.18 (F27): records cover only recorded games. */}
      <CoverageNote className="px-1" />
    </main>
  );
}
