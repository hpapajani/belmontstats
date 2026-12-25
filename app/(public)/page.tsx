import { and, asc, desc, eq, gte, isNotNull, isNull } from "drizzle-orm";
import Link from "next/link";
import { Search } from "lucide-react";
import { schoolConfig } from "@/config/school.config";
import { db } from "@/lib/db/client";
import { game, team } from "@/schema";
import { getAllTeams, getTodaysGames } from "@/lib/db/public-reads";
import {
  formatOpponentName,
  formatSportLabel,
  formatSportName,
  formatStatusLabel,
  getActiveSeasonForDate,
} from "@/lib/game/labels";
import { EditGameButton } from "@/components/edit-game-button";
import { SportIconBadge } from "@/components/sport-icon-badge";
import { HeroSlideshow, type HeroSlideItem } from "@/components/hero-slideshow";
import { EditPencilLink } from "@/components/edit-pencil-link";
import { getActiveSlides } from "@/lib/db/hero-slides";
import { CoverageNote } from "@/components/coverage-note";
import {
  RecentResultsStrip,
  type RecentResultItem,
} from "@/components/recent-results-strip";
import {
  UpcomingSchedule,
  type UpcomingGameItem,
} from "@/components/upcoming-schedule";
import type { SportName } from "@/config/school.config";

export const revalidate = 300;

const QUICK_QUESTIONS = [
  "Boys soccer record",
  "Who had the fastest 55m dash last year?",
] as const;

/**
 * The carousel photos, from the admin-managed list. If that list can't be read at all (for example the table
 * isn't set up yet), fall back to the photos named in school.config.ts so the homepage never breaks.
 * An empty list is NOT an error: it means "no slides", and the band shows a plain banner (design review Q. 6).
 */
async function getHeroSlides(): Promise<HeroSlideItem[]> {
  try {
    const rows = await getActiveSlides();
    return rows.map((r) => ({ desktop: r.desktopUrl, mobile: r.mobileUrl, alt: r.altText }));
  } catch {
    return schoolConfig.heroImages.map((src) => ({ desktop: src, mobile: src, alt: "" }));
  }
}

const SEASON_TITLE = { fall: "Fall", winter: "Winter", spring: "Spring" } as const;

async function getRecentResults(): Promise<RecentResultItem[]> {
  try {
    const rows = await db
      .select({
        gameId: game.id,
        teamId: team.id,
        sport: team.sport,
        gender: team.gender,
        opponent: game.opponent,
        homeAway: game.homeAway,
        date: game.date,
        teamScore: game.teamScore,
        opponentScore: game.opponentScore,
      })
      .from(game)
      .innerJoin(team, eq(game.teamId, team.id))
      .where(
        and(
          isNull(game.deletedAt),
          isNotNull(game.teamScore),
          isNotNull(game.opponentScore),
        ),
      )
      .orderBy(desc(game.date))
      .limit(8);

    return rows.map((r) => ({
      gameId: r.gameId,
      teamId: r.teamId,
      sport: r.sport as SportName,
      gender: r.gender,
      opponent: r.opponent,
      homeAway: r.homeAway,
      date: r.date,
      teamScore: r.teamScore,
      opponentScore: r.opponentScore,
    }));
  } catch (error) {
    console.error("Error fetching recent results:", error);
    return [];
  }
}

async function getUpcomingGames(): Promise<UpcomingGameItem[]> {
  try {
    const today = new Date().toISOString().slice(0, 10);
    const rows = await db
      .select({
        gameId: game.id,
        teamId: team.id,
        sport: team.sport,
        gender: team.gender,
        opponent: game.opponent,
        homeAway: game.homeAway,
        date: game.date,
      })
      .from(game)
      .innerJoin(team, eq(game.teamId, team.id))
      .where(
        and(
          isNull(game.deletedAt),
          gte(game.date, today),
          isNull(game.teamScore),
          isNull(game.opponentScore),
        ),
      )
      .orderBy(asc(game.date))
      .limit(6);

    return rows.map((r) => ({
      gameId: r.gameId,
      teamId: r.teamId,
      sport: r.sport as SportName,
      gender: r.gender,
      opponent: r.opponent,
      homeAway: r.homeAway,
      date: r.date,
    }));
  } catch (error) {
    console.error("Error fetching upcoming games:", error);
    return [];
  }
}

export default async function HomePage() {
  const [todaysGames, teams, recentResults, upcomingGames, heroSlides] = await Promise.all([
    getTodaysGames().catch(() => []),
    getAllTeams().catch(() => []),
    getRecentResults(),
    getUpcomingGames(),
    getHeroSlides(),
  ]);

  const activeSeason = getActiveSeasonForDate();
  const activeTeams = teams
    .filter((t) => t.seasonType === activeSeason)
    .sort((a, b) => {
      const sportCmp = formatSportName(a.sport).localeCompare(
        formatSportName(b.sport),
      );
      if (sportCmp !== 0) return sportCmp;
      return a.gender.localeCompare(b.gender);
    });

  return (
    <main className="grid gap-3.5">
      <section className="photo-band no-overlay relative flex min-h-[260px] flex-col justify-end md:min-h-[300px]">
        <HeroSlideshow slides={heroSlides} />
        <EditPencilLink href="/admin/site/carousel" label="Edit the homepage carousel" />
        <div className="relative z-10 flex flex-col gap-1.5 px-5 pt-6 pb-14">
          <h1 className="max-w-[16ch] text-[clamp(2rem,6vw,2.75rem)] leading-[1.05] font-bold tracking-tight text-white [text-shadow:0_1px_2px_rgba(0,0,0,0.6),0_2px_16px_rgba(0,0,0,0.55)]">
            {schoolConfig.name} {schoolConfig.mascot}
          </h1>
          <p className="max-w-[40ch] text-[0.9375rem] font-medium text-white [text-shadow:0_1px_2px_rgba(0,0,0,0.6),0_1px_12px_rgba(0,0,0,0.5)]">
            Schedules, final scores, box scores and season stats for every
            varsity team.
          </p>
          <div className="mt-3 flex max-w-[440px] flex-col gap-2.5">
            {QUICK_QUESTIONS.map((q) => (
              <Link
                key={q}
                href={`/search?q=${encodeURIComponent(q)}`}
                className="press search-orbit search-orbit-subtle relative flex h-11 w-full items-center rounded-search border border-transparent bg-raise/75 pr-14 pl-5 text-base text-fg shadow-[0_0_14px_rgba(40,85,155,0.45)] transition-shadow duration-500 ease-in-out hover:shadow-[0_0_28px_rgba(40,85,155,0.65)] focus-visible:border-[#28559b] focus-visible:ring-2 focus-visible:ring-[#28559b] focus-visible:outline-none"
              >
                <span className="min-w-0 truncate">{q}</span>
                <span
                  aria-hidden="true"
                  className="absolute top-1 right-1 grid h-9 w-9 place-items-center rounded-full bg-[#d0e1f4] text-[#28559b]"
                >
                  <Search size={18} />
                </span>
              </Link>
            ))}
          </div>
        </div>
      </section>

      <RecentResultsStrip results={recentResults} />
      {/* Legal audit T1.18 (F27): stats here cover only recorded games. */}
      <CoverageNote className="px-1" />

      <div className="grid items-start gap-3.5 min-[820px]:grid-cols-2">
        {activeTeams.length > 0 && (
          <section className="rounded-panel bg-panel px-4 pt-3.5 pb-4">
            <div className="mb-2 flex items-baseline justify-between gap-3">
              <h2 className="text-[1.0625rem] font-bold">
                {SEASON_TITLE[activeSeason]} teams
              </h2>
              <Link
                href="/teams"
                className="inline-flex min-h-11 items-center text-[0.9375rem] font-semibold text-link hover:underline"
              >
                All teams
              </Link>
            </div>
            <div className="flex flex-wrap gap-2">
              {activeTeams.map((t) => (
                <Link
                  key={t.teamId}
                  href={`/team/${t.teamId}`}
                  className="inline-flex min-h-11 items-center gap-2 rounded-ctl bg-raise px-3 font-semibold transition-colors hover:bg-track"
                >
                  <SportIconBadge sport={t.sport} gender={t.gender} size="sm" />
                  <span>{formatSportLabel(t.sport, t.gender)}</span>
                </Link>
              ))}
            </div>
          </section>
        )}

        <UpcomingSchedule games={upcomingGames} />
      </div>

      {todaysGames.length > 0 && (
        <section className="rounded-panel bg-panel px-4 pt-3.5 pb-2">
          <h2 className="text-[1.0625rem] font-bold">Today&apos;s games</h2>
          <ul className="mt-1">
            {todaysGames.map((g) => (
              <li
                key={g.gameId}
                className="flex min-h-14 items-center gap-3 border-t border-line py-2 text-sm first:border-t-0"
              >
                <SportIconBadge sport={g.sport} gender={g.gender} size="sm" />
                <Link
                  href={`/team/${g.teamId}`}
                  className="min-w-0 flex-1 hover:underline"
                >
                  <span className="block truncate font-semibold">
                    {formatSportLabel(g.sport, g.gender)}
                  </span>
                  <span className="text-muted">
                    {g.homeAway === "home" ? "vs." : "@"}{" "}
                    {formatOpponentName(g.opponent)} ({g.homeAway})
                  </span>
                </Link>
                <div className="flex shrink-0 items-center gap-2">
                  <Link
                    href={`/box-score/${g.gameId}`}
                    className="inline-flex min-h-11 items-center text-xs font-semibold text-link hover:underline"
                  >
                    {formatStatusLabel(g.status)}
                  </Link>
                  <EditGameButton
                    gameId={g.gameId}
                    status={g.status}
                    sport={g.sport}
                  />
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
    </main>
  );
}
