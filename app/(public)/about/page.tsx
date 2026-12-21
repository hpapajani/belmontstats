import type { Metadata } from "next";
import Link from "next/link";
import { Logo } from "@/components/logo";
import { schoolConfig } from "@/config/school.config";
import { EditPencilLink } from "@/components/edit-pencil-link";
import { getAboutPage } from "@/lib/db/site-content";
import { AboutBody } from "@/lib/markdown/about-page";

export const metadata: Metadata = {
  title: "About",
  description: `Volunteer stats crew operations, scraper sync details, and project history for Belmont Stats.`,
};

// The text comes from the database (edited at /admin/site/about). Saving revalidates this page at once; 5 minutes is the backstop.
export const revalidate = 300;

export default async function AboutPage() {
  const about = await getAboutPage();
  return (
    <main className="grid gap-3.5">
      <section className="photo-band min-h-[180px] sm:min-h-[200px]">
        <EditPencilLink href="/admin/site/about" label="Edit the About page" />
        <div className="flex min-h-[inherit] flex-col justify-end gap-3 p-4 sm:flex-row sm:items-end sm:justify-between sm:p-6">
          <div className="min-w-0">
            <h1 className="text-[clamp(1.75rem,5vw,2.25rem)] leading-[1.05] font-bold tracking-tight">
              {about.title}
            </h1>
            {about.subtitle ? (
              <p className="mt-1.5 max-w-[46ch] text-[0.9375rem] text-team-2">
                {about.subtitle}
              </p>
            ) : null}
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
        {about.versionLabel ? <span className="text-sm text-muted">{about.versionLabel}</span> : null}
      </div>

      {/* The editable part: cards from tables, panels from text (see lib/markdown/about-model.ts). */}
      <AboutBody body={about.body} />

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
