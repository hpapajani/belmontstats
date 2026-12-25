import type { Metadata } from "next";
import Link from "next/link";
import { AdminPage, AdminSection, btn, field } from "@/components/admin/page-template";
import { EmptyState } from "@/components/admin/empty-state";
import { StatusPill } from "@/components/status-pill";
import {
  getArchiveFilterOptions,
  getGamesArchive,
  getGamesOverview,
  ATTENTION_WINDOW_DAYS,
  type AdminGameRow,
} from "@/lib/db/admin-games";
import { getAllTeams } from "@/lib/db/public-reads";
import { formatSportLabel, formatStatusLabel } from "@/lib/game/labels";
import type { GameStatus } from "@/lib/game/effective-status";
import { formatScore, formatShortDay, formatStartTime, formatWeekdayDay } from "@/lib/admin/format";
import { gameTitle } from "@/lib/admin/game-label";
import { AddGameButton } from "./add-game-button";
import { GameActions } from "./game-actions";
import { PinStatusBadge } from "./pin-status-badge";
import { RefreshButton } from "./refresh-button";

export const metadata: Metadata = { title: "Games · Admin" };
export const dynamic = "force-dynamic";

const STATUS_CHOICES: GameStatus[] = [
  "scheduled",
  "awaiting_stats",
  "stats_submitted",
  "corrected",
  "stats_synced",
  "final_score_only",
  "no_data_available",
];

type SearchParams = { q?: string; team?: string; season?: string; status?: string; page?: string };

/** One line in the Today / Needs attention / Upcoming groups. */
function GameLine({ game, dateLabel, today = false }: { game: AdminGameRow; dateLabel: string; today?: boolean }) {
  return (
    <li className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-line py-3 first:border-t-0">
      <div className="min-w-0 flex-1">
        <p className="t-body flex flex-wrap items-baseline gap-x-3">
          <span className="t-label tabular-nums">{dateLabel}</span>
          <span className="font-semibold">{gameTitle(game)}</span>
          {game.teamScore !== null && game.opponentScore !== null && (
            <span className="tabular-nums">{formatScore(game.teamScore, game.opponentScore)}</span>
          )}
        </p>
        <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1">
          <StatusPill status={game.gameStatus} />
          <PinStatusBadge state={game.codeState} issuedAt={game.codeIssuedAt} />
        </p>
      </div>
      <GameActions game={game} showBoxScore={today} />
    </li>
  );
}

/** Builds a link to another page of the archive, keeping the current filters. */
function pageHref(sp: SearchParams, page: number): string {
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(sp)) if (v && k !== "page") params.set(k, v);
  if (page > 1) params.set("page", String(page));
  const qs = params.toString();
  return `/admin/games${qs ? `?${qs}` : ""}`;
}

export default async function AdminGamesPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const sp = await searchParams;
  const renderedAt = new Date();
  const status = STATUS_CHOICES.includes(sp.status as GameStatus) ? (sp.status as GameStatus) : undefined;
  const page = Math.max(1, Number(sp.page) || 1);

  const [overview, archive, options, currentTeams] = await Promise.all([
    getGamesOverview(renderedAt),
    getGamesArchive({ search: sp.q, teamId: sp.team, seasonId: sp.season, status, page }, renderedAt),
    getArchiveFilterOptions(),
    getAllTeams(),
  ]);
  const teamOptions = currentTeams.map((t) => ({
    teamId: t.teamId,
    label: `${formatSportLabel(t.sport, t.gender)} (${t.seasonLabel})`,
  }));
  const filtering = Boolean(sp.q || sp.team || sp.season || status);
  const from = archive.total === 0 ? 0 : (archive.page - 1) * archive.pageSize + 1;
  const to = Math.min(archive.total, archive.page * archive.pageSize);
  const lastPage = Math.max(1, Math.ceil(archive.total / archive.pageSize));

  return (
    <AdminPage
      title="Games"
      action={<AddGameButton teams={teamOptions} />}
      filters={
        // A plain HTML form with method="get": submitting reloads the page with ?q=...&team=... in the address.
        <form method="get" className="flex w-full flex-wrap items-end gap-3" role="search">
          <label className="t-label min-w-[12rem] flex-1">
            Search
            <input name="q" defaultValue={sp.q ?? ""} placeholder="Opponent or team" className={`${field} mt-1`} />
          </label>
          <label className="t-label">
            Team
            <select name="team" defaultValue={sp.team ?? ""} className={`${field} mt-1`}>
              <option value="">All teams</option>
              {options.teams.map((t) => (
                <option key={t.teamId} value={t.teamId}>
                  {t.label} · {t.seasonLabel}
                </option>
              ))}
            </select>
          </label>
          <label className="t-label">
            Season
            <select name="season" defaultValue={sp.season ?? ""} className={`${field} mt-1`}>
              <option value="">All seasons</option>
              {options.seasons.map((s) => (
                <option key={s.seasonId} value={s.seasonId}>
                  {s.label}
                </option>
              ))}
            </select>
          </label>
          <label className="t-label">
            Status
            <select name="status" defaultValue={status ?? ""} className={`${field} mt-1`}>
              <option value="">Any status</option>
              {STATUS_CHOICES.map((s) => (
                <option key={s} value={s}>
                  {/* the same plain words the rest of the site uses */}
                  {formatStatusLabel(s)}
                </option>
              ))}
            </select>
          </label>
          <button type="submit" className={`${btn.base} ${btn.secondary}`}>
            Apply
          </button>
          {filtering && (
            <Link href="/admin/games" className={`${btn.base} ${btn.quiet}`}>
              Clear filters
            </Link>
          )}
        </form>
      }
    >
      {/* TODAY: always shown, with an honest empty line */}
      <AdminSection title={`Today · ${formatWeekdayDay(overview.today)}`} aside={<RefreshButton renderedAt={renderedAt.toISOString()} />}>
        {overview.todayGames.length > 0 ? (
          <ul>
            {overview.todayGames.map((g) => (
              <GameLine key={g.gameId} game={g} today dateLabel={formatStartTime(g.startTime) || "All day"} />
            ))}
          </ul>
        ) : (
          <EmptyState
            message={
              overview.nextGame
                ? `No games today. Next: ${formatWeekdayDay(overview.nextGame.date)}, ${gameTitle(overview.nextGame)}.`
                : "No games today, and none scheduled yet."
            }
          />
        )}
      </AdminSection>

      {/* NEEDS ATTENTION and UPCOMING hide when empty; Needs attention says "All caught up." */}
      <AdminSection
        title={`Needs attention · ${overview.needsAttention.length}`}
        note={`Games from the last ${ATTENTION_WINDOW_DAYS} days with no score or no stats.`}
      >
        {overview.needsAttention.length > 0 ? (
          <ul>
            {overview.needsAttention.map((g) => (
              <GameLine key={g.gameId} game={g} dateLabel={formatShortDay(g.date)} />
            ))}
          </ul>
        ) : (
          <EmptyState message="All caught up." />
        )}
      </AdminSection>

      {overview.upcoming.length > 0 && (
        <AdminSection title="Upcoming" note={`The next ${ATTENTION_WINDOW_DAYS} days.`}>
          <ul>
            {overview.upcoming.map((g) => (
              <GameLine key={g.gameId} game={g} dateLabel={formatWeekdayDay(g.date)} />
            ))}
          </ul>
        </AdminSection>
      )}

      {/* ALL GAMES: searchable table, 50 per page */}
      <AdminSection
        title="All games"
        aside={
          <p className="t-label tabular-nums" aria-live="polite">
            {from}–{to} of {archive.total}
          </p>
        }
      >
        {archive.rows.length === 0 ? (
          <EmptyState
            message={filtering ? "No games match these filters." : "No games yet. Add the first one."}
            action={filtering ? <Link href="/admin/games" className="t-body text-link underline">Clear filters</Link> : undefined}
          />
        ) : (
          <div className="table-scroll relative">
            <table className="w-full min-w-[44rem] text-left">
              <caption className="sr-only">All games, newest first</caption>
              <thead>
                <tr className="border-b border-line">
                  {["Date", "Team", "Opponent", "Score", "Status", "Code", ""].map((h, i) => (
                    <th key={i} scope="col" className="t-th px-2 py-2">
                      {h === "" ? <span className="sr-only">Actions</span> : h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {archive.rows.map((g) => (
                  <tr key={g.gameId} className="border-b border-line align-middle">
                    <td className="t-body px-2 py-2 tabular-nums">{formatShortDay(g.date)}</td>
                    <td className="t-body px-2 py-2">{g.team}</td>
                    <td className="t-body px-2 py-2">{g.eventName ?? g.opponent}</td>
                    <td className="t-body px-2 py-2 tabular-nums">{formatScore(g.teamScore, g.opponentScore)}</td>
                    <td className="px-2 py-2">
                      <StatusPill status={g.gameStatus} />
                    </td>
                    <td className="px-2 py-2">
                      <PinStatusBadge state={g.codeState} issuedAt={g.codeIssuedAt} />
                    </td>
                    <td className="px-2 py-2">
                      <GameActions game={g} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {archive.total > archive.pageSize && (
          <nav aria-label="Pages of games" className="mt-4 flex items-center justify-end gap-2">
            {archive.page > 1 ? (
              <Link href={pageHref(sp, archive.page - 1)} className={`${btn.base} ${btn.secondary}`} aria-label="Previous page">
                ‹ Previous
              </Link>
            ) : null}
            <span className="t-label tabular-nums">
              Page {archive.page} of {lastPage}
            </span>
            {archive.page < lastPage ? (
              <Link href={pageHref(sp, archive.page + 1)} className={`${btn.base} ${btn.secondary}`} aria-label="Next page">
                Next ›
              </Link>
            ) : null}
          </nav>
        )}
      </AdminSection>
    </AdminPage>
  );
}
