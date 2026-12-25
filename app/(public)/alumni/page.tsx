import type { Metadata } from "next";
import { getAlumniBySport, type AlumnusHistory } from "@/lib/db/alumni";
import { formatGenderLabel, formatSportName } from "@/lib/game/labels";
import type { SportName } from "@/config/school.config";
import { CoverageNote } from "@/components/coverage-note";

export const revalidate = 300;

/**
 * 003-v3-roadmap/design-overhaul User Story 5 (contracts/new-pages.md):
 * graduated athletes browsable by sport, sub-grouped by the season(s)
 * they played that sport. Pure consumer of class-year-alumni-model's
 * getAlumniBySport(): if that feature hasn't migrated any athletes yet,
 * every sport renders the sparse-state message, which is accurate, not
 * an error.
 */
export const metadata: Metadata = { title: "Alumni" };

export default async function AlumniPage() {
  const bySport = await getAlumniBySport();
  const sports = [...bySport.keys()].sort((a, b) =>
    formatSportName(a).localeCompare(formatSportName(b)),
  );

  return (
    <main className="grid gap-3.5">
      <h1 className="px-1 text-2xl font-bold tracking-tight md:text-3xl">
        Alumni
      </h1>
      {/* Legal audit T1.18 (F27): stats here cover only recorded games. */}
      <CoverageNote className="px-1" />

      {sports.length === 0 ? (
        <section className="rounded-panel bg-panel p-4">
          <p className="text-muted">
            Building the alumni list. Check back as more athletes graduate.
          </p>
        </section>
      ) : (
        sports.map((sport) => (
          <SportSection
            key={sport}
            sport={sport}
            alumni={bySport.get(sport)!}
          />
        ))
      )}
    </main>
  );
}

function SportSection({
  sport,
  alumni,
}: {
  sport: SportName;
  alumni: AlumnusHistory[];
}) {
  const bySeasonLabel = new Map<string, AlumnusHistory[]>();
  for (const alum of alumni) {
    const seasonLabels = [
      ...new Set(
        alum.teams.filter((t) => t.sport === sport).map((t) => t.seasonLabel),
      ),
    ];
    for (const label of seasonLabels) {
      const list = bySeasonLabel.get(label) ?? [];
      list.push(alum);
      bySeasonLabel.set(label, list);
    }
  }
  const seasonLabels = [...bySeasonLabel.keys()].sort().reverse();

  return (
    <section className="rounded-panel bg-panel px-4 pt-3.5 pb-3">
      <h2 className="text-[1.0625rem] font-bold">{formatSportName(sport)}</h2>
      <div className="mt-2 space-y-3">
        {seasonLabels.map((label) => (
          <div key={label}>
            <h3 className="text-sm font-semibold text-muted">{label}</h3>
            <ul className="mt-1">
              {bySeasonLabel.get(label)!.map((alum) => {
                const gender = alum.teams.find(
                  (t) => t.sport === sport,
                )?.gender;
                return (
                  <li
                    key={alum.athleteId}
                    className="flex min-h-11 items-center justify-between gap-3 border-t border-line py-2 text-sm"
                  >
                    <span className="font-semibold">
                      {alum.firstName} {alum.lastName}
                      {gender ? ` (${formatGenderLabel(gender)})` : ""}
                    </span>
                    <span className="text-muted tabular-nums">
                      Class of {alum.classYear}
                    </span>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </div>
    </section>
  );
}
