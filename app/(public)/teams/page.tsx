import { FitText } from "@/components/fit-text";
import type { Metadata } from "next";
import { Fragment } from "react";
import Link from "next/link";
import {
  getAllTeams,
  type SeasonType,
  type TeamListing,
} from "@/lib/db/public-reads";
import { formatSportName } from "@/lib/game/labels";
import { SportIconBadge } from "@/components/sport-icon-badge";
import type { SportName } from "@/config/school.config";

export const revalidate = 300;

const SEASON_HEADINGS: Record<SeasonType, string> = {
  fall: "Fall",
  winter: "Winter",
  spring: "Spring",
};

const SEASON_ORDER: SeasonType[] = ["fall", "winter", "spring"];

interface SeasonRow {
  sport: SportName;
  boys: TeamListing | null;
  girls: TeamListing | null;
}

/**
 * Boys and girls teams of the same sport sit side by side. Sports only one
 * gender plays go at the bottom, packed so the two columns stay even.
 */
function buildRows(teams: TeamListing[]): SeasonRow[] {
  const bySport = new Map<SportName, SeasonRow>();
  for (const t of teams) {
    const row = bySport.get(t.sport) ?? { sport: t.sport, boys: null, girls: null };
    if (t.gender === "boys") row.boys = t;
    else row.girls = t;
    bySport.set(t.sport, row);
  }
  const byName = (a: SeasonRow, b: SeasonRow) =>
    formatSportName(a.sport).localeCompare(formatSportName(b.sport));
  const all = [...bySport.values()];
  const paired = all.filter((r) => r.boys && r.girls).sort(byName);
  const boysOnly = all.filter((r) => r.boys && !r.girls).sort(byName);
  const girlsOnly = all.filter((r) => !r.boys && r.girls).sort(byName);
  const unique: SeasonRow[] = [];
  for (let i = 0; i < Math.max(boysOnly.length, girlsOnly.length); i++) {
    const b = boysOnly[i];
    const g = girlsOnly[i];
    unique.push({
      sport: (b ?? g)!.sport,
      boys: b?.boys ?? null,
      girls: g?.girls ?? null,
    });
  }
  return [...paired, ...unique];
}

function groupBySeason(teams: TeamListing[]): Record<SeasonType, SeasonRow[]> {
  const buckets: Record<SeasonType, TeamListing[]> = { fall: [], winter: [], spring: [] };
  for (const t of teams) buckets[t.seasonType].push(t);
  return {
    fall: buildRows(buckets.fall),
    winter: buildRows(buckets.winter),
    spring: buildRows(buckets.spring),
  };
}

function TeamLink({ team }: { team: TeamListing | null }) {
  if (!team) return <span aria-hidden="true" />;
  return (
    <Link
      href={`/team/${team.teamId}`}
      className="press flex min-h-14 min-w-0 items-center gap-2 rounded-ctl bg-raise px-2.5 transition-colors hover:bg-track sm:gap-2.5 sm:px-2.5"
    >
      <SportIconBadge sport={team.sport} gender={team.gender} size="md" colored={false} />
      {/* one line always: shrinks only as much as needed to fit the button */}
      <FitText className="font-semibold" max={17} min={11}>{formatSportName(team.sport)}</FitText>
    </Link>
  );
}

export const metadata: Metadata = { title: "Teams" };

export default async function TeamsPage() {
  const teams = await getAllTeams();
  const grouped = groupBySeason(teams);

  return (
    <main className="grid gap-3.5">
      <div className="px-1">
        <h1 className="text-2xl font-bold tracking-tight md:text-3xl">Teams</h1>
        <p className="mt-1 text-[0.9375rem] text-muted">
          Pick a varsity program to see its schedule, roster and season leaders.
        </p>
      </div>

      {teams.length === 0 ? (
        <section className="rounded-panel bg-panel p-4">
          <p className="text-muted">No teams set up yet.</p>
        </section>
      ) : (
        SEASON_ORDER.filter((season) => grouped[season].length > 0).map(
          (season) => (
            <section
              key={season}
              className="rounded-panel bg-panel px-4 pt-3.5 pb-4"
            >
              <h2 className="text-[1.0625rem] font-bold">
                {SEASON_HEADINGS[season]}
              </h2>

              <div className="relative mt-3 grid grid-cols-2 gap-x-6 gap-y-2">
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-y-0 left-1/2 w-px -translate-x-1/2 bg-line"
                />
                <h3 className="px-1 text-sm font-bold text-boys">Boys</h3>
                <h3 className="px-1 text-sm font-bold text-girls">Girls</h3>
                {grouped[season].map((row) => (
                  <Fragment key={`${season}-${row.sport}-${row.boys?.teamId ?? row.girls?.teamId}`}>
                    <TeamLink team={row.boys} />
                    <TeamLink team={row.girls} />
                  </Fragment>
                ))}
              </div>
            </section>
          ),
        )
      )}
    </main>
  );
}
