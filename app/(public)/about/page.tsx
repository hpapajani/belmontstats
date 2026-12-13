import type { Metadata } from "next";
import Link from "next/link";
import { Logo } from "@/components/logo";
import { schoolConfig } from "@/config/school.config";

export const metadata: Metadata = {
  title: "About",
  description: `Volunteer stats crew operations, scraper sync details, and project history for Belmont Stats.`,
};

export default function AboutPage() {
  return (
    <main className="grid gap-3.5">
      <section className="photo-band min-h-[180px] sm:min-h-[200px]">
        <div className="flex min-h-[inherit] flex-col justify-end gap-3 p-4 sm:flex-row sm:items-end sm:justify-between sm:p-6">
          <div className="min-w-0">
            <h1 className="text-[clamp(1.75rem,5vw,2.25rem)] leading-[1.05] font-bold tracking-tight">
              About Belmont Stats
            </h1>
            <p className="mt-1.5 max-w-[46ch] text-[0.9375rem] text-team-2">
              Schedules, box scores, rosters, and career numbers for Belmont
              High School varsity sports.
            </p>
          </div>
          <div className="flex shrink-0 items-center text-white">
            <Logo size={44} />
          </div>
        </div>
      </section>

      <div className="flex items-center justify-between gap-3 px-1">
        <Link
          href="/"
          className="inline-flex min-h-11 items-center text-[0.9375rem] font-semibold text-link hover:underline"
        >
          Back to Home
        </Link>
        <span className="text-sm text-muted">Release 1.3 alpha</span>
      </div>

      <section className="grid grid-cols-1 gap-3.5 md:grid-cols-3">
        <div className="min-w-0 rounded-panel bg-panel p-4">
          <h2 className="text-[1.0625rem] font-bold">Student stats crew</h2>
          <p className="mt-2 text-sm leading-relaxed text-muted">
            Student managers and volunteer crews track game actions from the
            sideline. For soccer, field hockey, and lacrosse, crews chart goals,
            assists, shots on target, saves, and disciplinary cards.
          </p>
        </div>

        <div className="min-w-0 rounded-panel bg-panel p-4">
          <h2 className="text-[1.0625rem] font-bold">Scraper syncs</h2>
          <p className="mt-2 text-sm leading-relaxed text-muted">
            Game schedules and final scores sync with public sources,
            including MaxPreps and Athletic.net, to confirm match slates, meet dates,
            and dual-meet track outcomes.
          </p>
        </div>

        <div className="min-w-0 rounded-panel bg-panel p-4">
          <h2 className="text-[1.0625rem] font-bold">Project history</h2>
          <p className="mt-2 text-sm leading-relaxed text-muted">
            Belmont Stats started in September 2026 to give Marauder athletes,
            parents, and alumni a single clean record of varsity athletics
            across fall, winter, and spring seasons.
          </p>
        </div>
      </section>

      <section className="rounded-panel bg-panel p-4 sm:p-5">
        <h2 className="text-[1.0625rem] font-bold">How stat collection works</h2>
        <div className="mt-3 max-w-[70ch] space-y-3 text-sm leading-relaxed text-muted">
          <p>
            During home games and selected away contests, student crew members
            record game actions with paper charts and handheld stat sheets. After
            the final whistle, designated crew members use game-specific PINs to
            submit line scores and individual totals into the system.
          </p>
          <p>
            Each sport family uses an interface tailored to its scoring flow:
            pitch shot charts for soccer, inning scorecards for baseball and softball,
            set tallies for volleyball, and match flight results for tennis.
          </p>
          <p>
            Track and field distance marks and times round to two decimal places to match official league measurements.
            Dual-meet team scores are recorded to reflect complete win and loss standings.
          </p>
        </div>
      </section>

      <section className="rounded-panel bg-panel p-4 text-sm text-muted sm:p-5">
        <h2 className="text-[1.0625rem] font-bold text-fg">
          Community disclaimer
        </h2>
        {/* T1.14: open with the shared one-line disclaimer from config. */}
        <p className="mt-2 max-w-[70ch] font-semibold leading-relaxed text-fg">
          {schoolConfig.affiliationDisclaimer}
        </p>
        <p className="mt-2 max-w-[70ch] leading-relaxed">
          Belmont Stats is a student-run and volunteer-maintained community
          resource. It is not an official site of Belmont High School, the
          Belmont Public Schools district, or the Massachusetts Interscholastic
          Athletic Association (MIAA). Athlete names, jersey numbers, and game
          results reflect public varsity interscholastic competitions.
        </p>
        <p className="mt-2 max-w-[70ch] leading-relaxed">
          Photos on this site are used with permission from{" "}
          {schoolConfig.photographers.map((p, i) => (
            <span key={p.handle}>
              {i > 0 && " and "}
              <a href={p.url} className="underline" rel="noopener noreferrer" target="_blank">
                {p.name} (@{p.handle})
              </a>
            </span>
          ))}
          . Schedules and results come from MaxPreps and Athletic.net. See the{" "}
          <Link href="/privacy" className="underline">
            privacy page
          </Link>{" "}
          to ask for a removal.
        </p>
      </section>
    </main>
  );
}
