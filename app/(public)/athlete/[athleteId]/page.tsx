import type { Metadata } from "next";
import { DEFAULT_BANNER_IMAGE } from "@/lib/ui/banner";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getAthleteSeasonRollup } from "@/lib/rollup";
import { formatSportLabel } from "@/lib/game/labels";
import { Avatar } from "@/components/avatar";
import { SportIconBadge } from "@/components/sport-icon-badge";
import { SeasonSummary } from "./season-summary";
import { CoverageNote } from "@/components/coverage-note";
import { EditAthleteButton } from "@/components/edit-athlete-button";

export const revalidate = 300;

export async function generateMetadata({
  params,
}: {
  params: Promise<{ athleteId: string }>;
}): Promise<Metadata> {
  const { athleteId } = await params;
  const rollup = await getAthleteSeasonRollup(athleteId).catch(() => null);
  return { title: rollup ? `${rollup.firstName} ${rollup.lastName}` : "Athlete" };
}

export default async function AthletePage({
  params,
}: {
  params: Promise<{ athleteId: string }>;
}) {
  const { athleteId } = await params;
  const rollup = await getAthleteSeasonRollup(athleteId);
  if (!rollup) {
    notFound();
  }

  return (
    <main className="grid gap-3.5">
      {/* Banner: the admin's phone crop and desktop crop (see .athlete-band in globals.css); the site default when none. */}
      <header
        className="photo-band athlete-band flex min-h-[180px] flex-col"
        style={
          {
            "--band-d": `url('${rollup.bannerDesktopUrl ?? DEFAULT_BANNER_IMAGE}')`,
            "--band-m": `url('${rollup.bannerMobileUrl ?? rollup.bannerDesktopUrl ?? DEFAULT_BANNER_IMAGE}')`,
          } as React.CSSProperties
        }
      >
        {/* Pencil: appears only for a logged-in admin (see the component for how). */}
        <EditAthleteButton athleteId={athleteId} />
        <div className="mt-auto flex items-center gap-4 px-4 pt-9 pb-4 sm:px-5">
          <Avatar size={76} src={rollup.avatarUrl} className="shrink-0" />
          <div className="min-w-0">
            <h1 className="text-[clamp(1.5rem,5vw,2.25rem)] leading-[1.05] font-bold tracking-tight">
              {rollup.firstName} {rollup.lastName}
            </h1>
            {rollup.nicknames && rollup.nicknames.length > 0 ? (
              <p className="mt-0.5 text-[0.8125rem] text-team-2">
                {rollup.nicknames.map((n) => `\u201C${n}\u201D`).join(" · ")}
              </p>
            ) : null}
            <p className="mt-1 text-[0.9375rem] text-team-2">
              {rollup.gamesRecorded} of {rollup.gamesPlayed} games recorded this
              season
            </p>
          </div>
        </div>
      </header>

      {/* Legal audit T1.18 (F27): stats here cover only recorded games. */}
      <CoverageNote className="px-1" />

      {rollup.teams.length === 0 ? (
        <p className="rounded-panel bg-panel p-4 text-muted">
          Not on a roster yet.
        </p>
      ) : (
        rollup.teams.map((t) => (
          <section key={t.teamId} className="grid gap-2 tabular-nums">
            <div className="flex flex-wrap items-baseline justify-between gap-x-3 px-1">
              <h2 className="flex items-center gap-2 text-[1.0625rem] font-bold">
                <SportIconBadge sport={t.sport} gender={t.gender} size="sm" />
                {formatSportLabel(t.sport, t.gender)}
              </h2>
              <span className="text-sm text-muted">
                {t.gamesRecorded} of {t.gamesPlayed} games recorded
              </span>
            </div>
            {t.gamesRecorded === 0 ? (
              <p className="rounded-panel bg-panel p-4 text-muted">
                No statistics recorded yet.{" "}
                <Link
                  href={`/team/${t.teamId}`}
                  className="font-semibold text-link hover:underline"
                >
                  See the team schedule
                </Link>
              </p>
            ) : (
              <SeasonSummary summary={t.summary} />
            )}
          </section>
        ))
      )}
    </main>
  );
}
