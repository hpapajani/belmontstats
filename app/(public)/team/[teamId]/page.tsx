import { formatSportLabel as formatTeamTitle } from "@/lib/game/labels";
import type { Metadata } from "next";
import Link from "next/link";
import { getTeamHeaderImage } from "@/lib/ui/banner";
import { TeamHeroImage } from "@/components/team-hero-image";
import { EditPencilLink } from "@/components/edit-pencil-link";
import { getResolvedTeamHeroByTeamId } from "@/lib/db/team-hero";
import { notFound } from "next/navigation";
import { and, desc, eq } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { season, team } from "@/schema";
import { schoolConfig } from "@/config/school.config";
import {
  getTeamSchedule,
  getTeamSeasonHistory,
  type TeamScheduleGame,
} from "@/lib/db/public-reads";
import {
  computeTeamRecord,
  formatOpponentName,
  formatSportLabel,
  formatTeamRecord,
} from "@/lib/game/labels";
import { Avatar } from "@/components/avatar";
import { SportIconBadge } from "@/components/sport-icon-badge";
import { SeasonSelect } from "./season-select";
import { dataCreditFor } from "@/lib/ui/data-credit";
import { ScheduleSection } from "./schedule-section";
import { CoverageNote } from "@/components/coverage-note";
import { formatDisplayDate } from "@/lib/game/format-date";
import { getTeamEventLeaders } from "@/lib/db/track-leaders";
import { SeasonLeaders } from "./season-leaders";

export const revalidate = 300;

function mostRecentOrNext(games: TeamScheduleGame[]) {
  const played = games.filter(
    (g) => g.teamScore !== null && g.opponentScore !== null,
  );
  const mostRecent = played[played.length - 1];
  if (mostRecent) {
    return mostRecent;
  }
  return games.find((g) => g.status === "scheduled") ?? null;
}

function byDateDescending(a: TeamScheduleGame, b: TeamScheduleGame): number {
  return a.date < b.date ? 1 : a.date > b.date ? -1 : 0;
}

/**
 * design-overhaul follow-up: the schedule preview should read as "what's
 * happening": the next scheduled game and recent results, most-recent-
 * first, without spoiling the rest of the season's future games. `games`
 * arrives ascending by date (getTeamSchedule's own ordering); the cutoff
 * is the earliest still-`scheduled` (i.e. not yet played) game, so nothing
 * further into the future than that one shows in the preview.
 */
const MAX_PREVIEW_GAMES = 12;

function buildSchedulePreview(games: TeamScheduleGame[]): TeamScheduleGame[] {
  const nextGame = games.find((g) => g.status === "scheduled");
  const withinWindow = nextGame
    ? games.filter((g) => g.date <= nextGame.date)
    : games;
  return [...withinWindow].sort(byDateDescending).slice(0, MAX_PREVIEW_GAMES);
}

async function resolveTeamIdBySlug(slug: string): Promise<string | null> {
  const parts = slug.toLowerCase().split("-");
  const gender = parts[parts.length - 1];
  const sport = parts.slice(0, -1).join("_");
  if ((gender === "boys" || gender === "girls") && sport) {
    const rows = await db
      .select({ id: team.id })
      .from(team)
      .innerJoin(season, eq(team.seasonId, season.id))
      .where(and(eq(team.sport, sport), eq(team.gender, gender)))
      .orderBy(desc(season.startDate))
      .limit(1);
    if (rows[0]) {
      return rows[0].id;
    }
  }
  return null;
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ teamId: string }>;
}): Promise<Metadata> {
  const { teamId } = await params;
  const data = await getTeamSchedule(teamId).catch(() => null);
  return { title: data ? formatTeamTitle(data.sport, data.gender) : "Team" };
}

export default async function TeamPage({
  params,
  searchParams,
}: {
  params: Promise<{ teamId: string }>;
  searchParams: Promise<{ season?: string }>;
}) {
  const { teamId: pathTeamId } = await params;
  const { season: seasonTeamId } = await searchParams;
  let effectiveTeamId = seasonTeamId ?? pathTeamId;

  const isUuid =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      effectiveTeamId,
    );
  if (!isUuid) {
    const resolved = await resolveTeamIdBySlug(effectiveTeamId);
    if (resolved) {
      effectiveTeamId = resolved;
    }
  }

  const data = await getTeamSchedule(effectiveTeamId);
  if (!data) {
    notFound();
  }

  const history = await getTeamSeasonHistory(data.sport, data.gender);
  const seasonOptions = history.map((h) => ({
    teamId: h.teamId,
    seasonLabel: h.seasonLabel,
  }));
  const currentSeason = history.find((h) => h.teamId === effectiveTeamId);
  const record = computeTeamRecord(data.games);
  const recordLabel = formatTeamRecord(record);

  const highlight = mostRecentOrNext(data.games);
  const previewGames = buildSchedulePreview(data.games);
  const dataCredit = dataCreditFor(data.sport); // T1.11: "Schedule data: MaxPreps" etc.
  const allGamesDescending = [...data.games].sort(byDateDescending);
  // The hero photo: this season's own, else the nearest other season's, else the built-in default (lib/ui/team-hero.ts).
  const hero = await getResolvedTeamHeroByTeamId(effectiveTeamId).catch(() => null);
  const teamName = formatSportLabel(data.sport, data.gender);
  // Track teams get a "Season leaders" card (best marks per event).
  const isTrackTeam = data.sport === "track" || data.sport === "outdoor_track";
  const leaders = isTrackTeam ? await getTeamEventLeaders(effectiveTeamId) : [];

  return (
    <main className="grid gap-3.5">
      {/* Team banner: real team photo under the navy-to-maroon overlay (or the placeholder), sport badge, season record, section tabs. */}
      <header
        aria-label="Team review"
        className="photo-band flex min-h-[240px] flex-col sm:min-h-[280px]"
      >
        <TeamHeroImage
          desktop={hero?.desktop ?? getTeamHeaderImage(data.sport, data.gender)}
          mobile={hero?.mobile ?? getTeamHeaderImage(data.sport, data.gender)}
        />
        <EditPencilLink href={`/admin/teams/${effectiveTeamId}/hero`} label="Edit this team's hero photo" />
        <div className="mt-auto flex flex-wrap items-end justify-between gap-3 px-4 pt-14 sm:px-5">
          <div className="flex min-w-0 items-center gap-3">
            <SportIconBadge
              sport={data.sport}
              gender={data.gender}
              size="lg"
              className="shrink-0"
            />
            <div className="min-w-0">
              <h1 className="text-[clamp(1rem,calc((100vw-140px)/11),2.25rem)] leading-[1.05] font-bold tracking-tight whitespace-nowrap">
                {teamName}
              </h1>
              <p className="mt-1 text-[0.9375rem] text-team-2">
                {schoolConfig.name} {schoolConfig.mascot}
              </p>
            </div>
          </div>
          <div className="text-right">
            <span className="block text-[2.5rem] leading-none font-extrabold tracking-tight tabular-nums">
              {recordLabel}
            </span>
            <span className="text-sm text-team-2">
              {currentSeason ? currentSeason.seasonLabel : "Record"}
            </span>
          </div>
        </div>
        <nav
          aria-label="Team sections"
          className="flex gap-3 px-4 pt-3.5 sm:gap-4 sm:px-5"
        >
          <a href="#top" aria-current="page" className="band-tab">
            Overview
          </a>
          <a href="#schedule" className="band-tab">
            Schedule
          </a>
          {leaders.length > 0 && (
            <a href="#leaders" className="band-tab">
              Leaders
            </a>
          )}
          <a href="#roster" className="band-tab">
            Roster
          </a>
          <Link href={`/team/${effectiveTeamId}/history`} className="band-tab">
            History
          </Link>
        </nav>
      </header>

      {seasonOptions.length > 1 && (
        <div className="flex items-center gap-2.5">
          <SeasonSelect
            options={seasonOptions}
            currentTeamId={effectiveTeamId}
          />
        </div>
      )}

      {/* FR-001: most recent result or next game, above the fold, no scrolling needed. */}
      <section id="top" className="scroll-mt-20 rounded-panel bg-panel px-4 py-3">
        <h2 className="sr-only">Latest game</h2>
        {highlight ? (
          <Link
            href={`/box-score/${highlight.gameId}`}
            className="flex min-h-11 items-center justify-between gap-3 hover:underline"
          >
            <span className="min-w-0">
              <span className="block truncate font-semibold">
                vs. {formatOpponentName(highlight.opponent)} ({highlight.homeAway}
                )
              </span>
              <span className="text-sm text-muted">{formatDisplayDate(highlight.date)}</span>
            </span>
            {highlight.teamScore !== null &&
            highlight.opponentScore !== null ? (
              <span
                className={`text-2xl font-extrabold tabular-nums ${
                  highlight.teamScore > highlight.opponentScore
                    ? "text-win"
                    : highlight.teamScore < highlight.opponentScore
                      ? "text-loss"
                      : ""
                }`}
              >
                {highlight.teamScore}-{highlight.opponentScore}
              </span>
            ) : (
              <span className="text-muted">Upcoming</span>
            )}
          </Link>
        ) : (
          <p className="text-muted">No games yet this season.</p>
        )}
      </section>

      {/* FR-005: real 2-column layout at 860px and wider (schedule left, roster right); single column below. */}
      <div className="grid grid-cols-1 items-start gap-3.5 min-[860px]:grid-cols-2">
        <section
          id="schedule"
          className="min-w-0 scroll-mt-20 rounded-panel bg-panel px-4 pt-3.5 pb-3"
        >
          <h2 className="text-[1.0625rem] font-bold">Schedule</h2>
          <ScheduleSection
            previewGames={previewGames}
            allGames={allGamesDescending}
            sport={data.sport}
          />
          {dataCredit && (
            <p className="mt-3 text-xs text-muted">{dataCredit}</p>
          )}
          {/* Legal audit T1.18 (F27): stats here cover only recorded games. */}
          <CoverageNote className="mt-1" />
        </section>

        <section
          id="roster"
          className="min-w-0 scroll-mt-20 rounded-panel bg-panel px-4 pt-3.5 pb-3"
        >
          <div className="flex items-baseline justify-between gap-3">
            <h2 className="text-[1.0625rem] font-bold">Roster</h2>
            <span className="text-sm text-muted">
              {data.roster.length} players
            </span>
          </div>
          {data.roster.length === 0 ? (
            <p className="mt-3 text-muted">No roster entered yet.</p>
          ) : (
            <ul className="mt-1 grid grid-cols-1 gap-x-3.5 sm:grid-cols-2">
              {data.roster.map((a) => (
                <li key={a.id}>
                  <Link
                    href={`/athlete/${a.id}`}
                    className="group flex min-h-12 items-center gap-2.5 border-t border-line"
                  >
                    {a.jerseyNumber !== null ? (
                      <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-raise text-sm font-extrabold tabular-nums">
                        {a.jerseyNumber}
                      </span>
                    ) : (
                      <Avatar size={32} className="shrink-0" />
                    )}
                    <span className="min-w-0 truncate font-semibold group-hover:text-link">
                      {a.firstName} {a.lastName}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
      {leaders.length > 0 && <SeasonLeaders leaders={leaders} />}
    </main>
  );
}
