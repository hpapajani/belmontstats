import type { Metadata } from "next";
import { DEFAULT_BANNER_IMAGE } from "@/lib/ui/banner";
import { eq } from "drizzle-orm";
import { notFound } from "next/navigation";
import { db } from "@/lib/db/client";
import { athlete } from "@/schema";
import { getAthleteSeasonRollup } from "@/lib/rollup";
import { computeGrade } from "@/lib/athlete/grade";
import { formatSportLabel } from "@/lib/game/labels";
import { Avatar } from "@/components/avatar";
import { SportIconBadge } from "@/components/sport-icon-badge";
import { SeasonSummary } from "../season-summary";
import { CoverageNote } from "@/components/coverage-note";

export const revalidate = 300;

/**
 * 003-v3-roadmap/design-overhaul User Story 3: all-time stats across
 * every season and sport the athlete has played, on one page. Reuses
 * `getAthleteSeasonRollup()` (lib/rollup) as-is. It already merges a
 * multi-sport athlete's stats via `roster_entry` with no season filter,
 * so this page is substantially a display layer, not new aggregation.
 */
export async function generateMetadata({
  params,
}: {
  params: Promise<{ athleteId: string }>;
}): Promise<Metadata> {
  const { athleteId } = await params;
  const rollup = await getAthleteSeasonRollup(athleteId).catch(() => null);
  return { title: rollup ? `${rollup.firstName} ${rollup.lastName} career` : "Athlete" };
}

export default async function AthleteCareerPage({
  params,
}: {
  params: Promise<{ athleteId: string }>;
}) {
  const { athleteId } = await params;
  const rollup = await getAthleteSeasonRollup(athleteId);
  if (!rollup) {
    notFound();
  }

  const [athleteRow] = await db
    .select({ classYear: athlete.classYear, grade: athlete.grade })
    .from(athlete)
    .where(eq(athlete.id, athleteId));
  const computed = athleteRow ? computeGrade(athleteRow.classYear, new Date()) : null;
  const classLabel =
    computed?.kind === "alumni"
      ? "Alumnus"
      : computed?.kind === "grade"
        ? `Grade ${computed.value}`
        : athleteRow?.grade !== null && athleteRow?.grade !== undefined
          ? `Grade ${athleteRow.grade}`
          : null;

  return (
    <main className="grid gap-3.5">
      <header
        className="photo-band flex min-h-[180px] flex-col"
        style={{
          backgroundImage: `url('${DEFAULT_BANNER_IMAGE}')`,
          backgroundSize: "cover",
          backgroundPosition: "center 22%",
        }}
      >
        <div className="mt-auto flex items-center gap-4 px-4 pt-9 pb-4 sm:px-5">
          <Avatar size={76} className="shrink-0" />
          <div className="min-w-0">
            <h1 className="text-[clamp(1.5rem,5vw,2.25rem)] leading-[1.05] font-bold tracking-tight">
              {rollup.firstName} {rollup.lastName}
            </h1>
            <p className="mt-1 text-[0.9375rem] text-team-2">
              Career profile{classLabel ? `, ${classLabel}` : ""}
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
                No statistics recorded yet.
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
