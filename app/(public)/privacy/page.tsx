import type { Metadata } from "next";
import { schoolConfig } from "@/config/school.config";

export const metadata: Metadata = {
  title: "Privacy",
  description: "What Belmont Stats shows, where it comes from, and what it collects about visitors.",
};

/**
 * Legal audit T1.3 (finding F3): a plain-language privacy page. Everything
 * here must stay TRUE to what the code does. If you change what is collected
 * or shown (see T3.5 for the data-cleanup job), update this page too.
 */
export default function PrivacyPage() {
  const { takedownContactEmail } = schoolConfig;
  return (
    <main className="grid gap-3.5">
      <header className="rounded-panel bg-panel p-4 sm:p-5">
        <h1 className="text-xl font-extrabold">Privacy</h1>
        <p className="mt-2 max-w-[70ch] text-sm leading-relaxed text-muted">
          {schoolConfig.affiliationDisclaimer} It is not run by{" "}
          {schoolConfig.fullName}, Belmont Public Schools or the MIAA.
        </p>
      </header>

      <Section title="What this site shows about athletes">
        <p>
          Athlete first and last names, jersey numbers, grade or graduation
          year (&ldquo;Class of&rdquo;), the teams they play on, and their game
          statistics. Former students (alumni) stay listed with their past
          seasons.
        </p>
      </Section>

      <Section title="Where that information comes from">
        <ul className="list-disc space-y-1 pl-5">
          <li>Rosters and stats typed in by the student stats crew and the site administrator.</li>
          <li>Public schedules and scores from MaxPreps.</li>
          <li>Public meet results from Athletic.net.</li>
        </ul>
      </Section>

      <Section title="What we collect about visitors">
        <ul className="list-disc space-y-1 pl-5">
          <li>
            Anonymous page-view records: which page was viewed, when, and a
            scrambled (hashed) code made from the visitor&rsquo;s browser and
            network address. The code changes every day and is made with a
            secret key, so it is not meant to identify anyone. We do not use
            advertising or cross-site tracking.
          </li>
          <li>
            Your network (IP) address is used briefly to limit how fast one
            visitor can search or submit, so the site stays available for
            everyone. Anonymous page-view records are kept; they contain no names or addresses.
          </li>
          <li>Stat crew members who enter stats have their typed name and IP address recorded for accountability. These are never shown publicly.</li>
          <li>We do not have accounts, sign-ups or comment forms for visitors.</li>
        </ul>
      </Section>

      <Section title="AI search">
        <p>
          Questions typed into search, and the statistics needed to answer
          them, are sent to Google&rsquo;s Gemini AI service to write an
          answer. Do not type personal information into the search box.
        </p>
      </Section>

      <Section title="Ask for something to be removed">
        <p>
          Any student, parent or guardian can ask for an athlete to be hidden
          from the whole site: their name disappears from every page, search
          result and AI answer (their stats stay in team totals, shown as
          &ldquo;Athlete 1&rdquo;). You can also ask us to remove a photo or
          correct a mistake.
        </p>
        <p className="mt-2 font-semibold text-fg">
          {takedownContactEmail ? (
            <>
              Email{" "}
              <a href={`mailto:${takedownContactEmail}`} className="underline">
                {takedownContactEmail}
              </a>{" "}
              with the athlete&rsquo;s name and what you would like removed.
            </>
          ) : (
            // T1.16: honest wording. No date or process is promised, because
            // the removal-request system is a later TODO (design_plans/TODOS.md).
            // Setting takedownContactEmail in config brings the email back.
            "There is no public contact address for requests yet. This page will be updated when one is set up."
          )}
        </p>
      </Section>
    </main>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-panel bg-panel p-4 sm:p-5">
      <h2 className="text-[1.0625rem] font-bold">{title}</h2>
      <div className="mt-2 max-w-[70ch] text-sm leading-relaxed text-muted">{children}</div>
    </section>
  );
}
