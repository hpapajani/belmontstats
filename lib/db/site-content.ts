import { eq } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { sitePage } from "@/schema";
import { InvalidContentError } from "@/lib/errors";
import { safeRevalidatePath } from "@/lib/cache/revalidate";

/** Admin-editable pages. For now only "about". */

export interface AboutPage {
  title: string;
  subtitle: string;
  versionLabel: string;
  body: string;
}

export const ABOUT_LIMITS = { title: 120, subtitle: 240, versionLabel: 40, body: 20000 } as const;

/**
 * What the About page says before anyone edits it, and the fallback if the row is missing. This is the
 * same text the SQL setup script puts in the database (scripts/sql/2026-12-site-content-tables.sql).
 */
export const DEFAULT_ABOUT: AboutPage = {
  title: "About Belmont Stats",
  subtitle: "Schedules, box scores, rosters, and career numbers for Belmont High School varsity sports.",
  versionLabel: "Release 1.3 alpha",
  body: `| **Student stats crew** Student managers and volunteer crews track game actions from the sideline. For soccer, field hockey, and lacrosse, crews chart goals, assists, shots on target, saves, and disciplinary cards. | **Scraper syncs** Game schedules and final scores sync with public sources, including MaxPreps and Athletic.net, to confirm match slates, meet dates, and dual-meet track outcomes. | **Project history** Belmont Stats started in September 2026 to give Marauder athletes, parents, and alumni a single clean record of varsity athletics across fall, winter, and spring seasons. |
|---|---|---|

## How stat collection works

During home games and selected away contests, student crew members record game actions with paper charts and handheld stat sheets. After the final whistle, designated crew members use game-specific PINs to submit line scores and individual totals into the system.

Each sport family uses an interface tailored to its scoring flow: pitch shot charts for soccer, inning scorecards for baseball and softball, set tallies for volleyball, and match flight results for tennis.

Track and field distance marks and times round to two decimal places to match official league measurements. Dual-meet team scores are recorded to reflect complete win and loss standings.
`,
};

/** The About page content. Falls back to the built-in text if the table or row is missing (so /about never breaks). */
export async function getAboutPage(): Promise<AboutPage> {
  try {
    const [row] = await db.select().from(sitePage).where(eq(sitePage.slug, "about")).limit(1);
    if (!row) return DEFAULT_ABOUT;
    return { title: row.title, subtitle: row.subtitle, versionLabel: row.versionLabel, body: row.body };
  } catch {
    return DEFAULT_ABOUT;
  }
}

export async function saveAboutPage(input: AboutPage): Promise<void> {
  const title = input.title.trim();
  const subtitle = input.subtitle.trim();
  const versionLabel = input.versionLabel.trim();
  if (!title) throw new InvalidContentError("Give the page a title");
  if (title.length > ABOUT_LIMITS.title) throw new InvalidContentError(`The title is too long (limit ${ABOUT_LIMITS.title} characters)`);
  if (subtitle.length > ABOUT_LIMITS.subtitle) throw new InvalidContentError(`The subtitle is too long (limit ${ABOUT_LIMITS.subtitle} characters)`);
  if (versionLabel.length > ABOUT_LIMITS.versionLabel) throw new InvalidContentError(`The version label is too long (limit ${ABOUT_LIMITS.versionLabel} characters)`);
  if (input.body.length > ABOUT_LIMITS.body) throw new InvalidContentError(`The page text is too long (limit ${ABOUT_LIMITS.body} characters)`);
  const values = { title, subtitle, versionLabel, body: input.body, updatedAt: new Date() };
  // "Upsert": insert the row, or update it if the slug already exists (Python: dict.update on a key).
  await db.insert(sitePage).values({ slug: "about", ...values }).onConflictDoUpdate({ target: sitePage.slug, set: values });
  safeRevalidatePath("/about");
}
