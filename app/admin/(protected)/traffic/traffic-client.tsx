"use client";

import { useState } from "react";
import { AdminPage, AdminSection } from "@/components/admin/page-template";
import { EmptyState } from "@/components/admin/empty-state";
import { RefreshButton } from "../games/refresh-button";
import type { FanOverview, LiveUpdateGateStatus, RecentViewItem, TopGame, VisitedTeamMetric } from "@/lib/db/traffic";
import { describePath } from "@/lib/db/traffic-format";
import { formatShortDay, formatWhen } from "@/lib/admin/format";
import { formatSportLabel } from "@/lib/game/labels";
import type { Gender, SportName } from "@/config/school.config";

/** "Girls Soccer" from raw database values; falls back to the raw text if it is not a known sport. */
function teamName(sport: string, gender: string): string {
  return formatSportLabel(sport as SportName, gender as Gender);
}

/** Change versus the previous 30 days, in words: "up 12%", "down 5%", "no change", or "new". */
function compare(cur: number, prev: number): string {
  if (prev === 0) return cur === 0 ? "No visits in either period" : "Up from none in the 30 days before";
  // A tiny earlier number makes a percentage meaningless (1 to 318 is "31700%"), so show the count instead.
  if (prev < 10) return `${cur >= prev ? "Up" : "Down"} from ${prev} ${prev === 1 ? "visit" : "visits"} in the 30 days before`;
  const pct = Math.round(((cur - prev) / prev) * 100);
  if (pct === 0) return "No change from the 30 days before";
  return `${pct > 0 ? "Up" : "Down"} ${Math.abs(pct)}% from the 30 days before`;
}

/** The 30-day line, drawn by hand as an SVG (no chart library needed for one line). */
function TrendLine({ trend }: { trend: FanOverview["trend"] }) {
  const w = 600;
  const h = 120;
  const max = Math.max(1, ...trend.map((t) => t.views));
  const x = (i: number) => (i / (trend.length - 1)) * w;
  const y = (v: number) => h - 8 - (v / max) * (h - 16);
  const points = trend.map((t, i) => `${x(i).toFixed(1)},${y(t.views).toFixed(1)}`).join(" ");
  const first = trend[0]!;
  const last = trend[trend.length - 1]!;
  return (
    <figure>
      <svg viewBox={`0 0 ${w} ${h}`} role="img" aria-label={`Fan visits per day, ${formatShortDay(first.day)} to ${formatShortDay(last.day)}. Busiest day: ${max} visits.`} preserveAspectRatio="none" className="h-32 w-full text-link">
        <polyline points={points} fill="none" stroke="currentColor" strokeWidth="2" vectorEffect="non-scaling-stroke" />
      </svg>
      <figcaption className="t-label flex justify-between">
        <span>{formatShortDay(first.day)}</span>
        <span>Busiest day: {max}</span>
        <span>{formatShortDay(last.day)}</span>
      </figcaption>
    </figure>
  );
}

export function TrafficClient({
  overview,
  topGames,
  topTeams,
  recentViews,
  gateStatus,
  renderedAt,
}: {
  renderedAt: string;
  overview: FanOverview;
  topGames: TopGame[];
  topTeams: VisitedTeamMetric[];
  recentViews: RecentViewItem[];
  gateStatus: LiveUpdateGateStatus;
}) {
  const [filter, setFilter] = useState<"all" | "fan" | "crew">("fan");
  const shown = recentViews.filter((v) => filter === "all" || v.viewType === filter);
  const now = new Date();

  return (
    <AdminPage title="Traffic" action={<RefreshButton renderedAt={renderedAt} />}>
      <AdminSection title="Fan visits, last 30 days" note="Visits to the public site. Stat crew entering scores are not counted.">
        {overview.fanViews30d === 0 && overview.fanViewsPrev30d === 0 ? (
          <EmptyState message="No visits yet in the last 30 days." />
        ) : (
          <div className="space-y-4">
            <div className="flex flex-wrap items-baseline gap-x-8 gap-y-1">
              <p>
                <span className="t-number">{overview.fanViews30d.toLocaleString()}</span> <span className="t-body text-muted">visits</span>
              </p>
              <p>
                <span className="t-number">{overview.uniqueViewers30d.toLocaleString()}</span> <span className="t-body text-muted">different visitors</span>
              </p>
              <p className="t-body text-muted">{compare(overview.fanViews30d, overview.fanViewsPrev30d)}</p>
            </div>
            <TrendLine trend={overview.trend} />
          </div>
        )}
      </AdminSection>

      <AdminSection title="Top games this week" note="Box scores fans opened the most in the last 7 days.">
        {topGames.length === 0 ? (
          <EmptyState message="No box score visits this week." />
        ) : (
          <div className="table-scroll relative overflow-x-auto">
            <table className="t-body w-full text-left">
              <thead>
                <tr>
                  <th scope="col" className="t-th py-2 pr-4">Game</th>
                  <th scope="col" className="t-th py-2 pr-4">Date</th>
                  <th scope="col" className="t-th py-2 text-right">Visits</th>
                </tr>
              </thead>
              <tbody>
                {topGames.map((g) => (
                  <tr key={g.gameId} className="border-t border-line">
                    <td className="py-2 pr-4">{teamName(g.sport, g.gender)} vs {g.opponent}</td>
                    <td className="py-2 pr-4">{g.date ? formatShortDay(g.date) : "—"}</td>
                    <td className="py-2 text-right tabular-nums">{g.views.toLocaleString()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </AdminSection>

      <AdminSection title="Top teams" note="Team pages fans opened the most in the last 30 days.">
        {topTeams.length === 0 ? (
          <EmptyState message="No team page visits in the last 30 days." />
        ) : (
          <div className="table-scroll relative overflow-x-auto">
            <table className="t-body w-full text-left">
              <thead>
                <tr>
                  <th scope="col" className="t-th py-2 pr-4">Team</th>
                  <th scope="col" className="t-th py-2 pr-4">Season</th>
                  <th scope="col" className="t-th py-2 text-right">Visits</th>
                  <th scope="col" className="t-th py-2 text-right">Share</th>
                </tr>
              </thead>
              <tbody>
                {topTeams.map((t) => (
                  <tr key={t.teamId} className="border-t border-line">
                    <td className="py-2 pr-4">{teamName(t.sport, t.gender)}</td>
                    <td className="py-2 pr-4 text-muted">{t.seasonLabel}</td>
                    <td className="py-2 text-right tabular-nums">{t.viewCount.toLocaleString()}</td>
                    <td className="py-2 text-right tabular-nums text-muted">{t.percentage}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </AdminSection>

      <AdminSection
        title="Recent visits"
        aside={
          <div role="group" aria-label="Show visits from" className="flex gap-1">
            {(["fan", "crew", "all"] as const).map((f) => (
              <button
                key={f}
                type="button"
                aria-pressed={filter === f}
                onClick={() => setFilter(f)}
                className={`t-button min-h-11 rounded-ctl px-3 ${filter === f ? "bg-raise font-semibold" : "text-muted hover:bg-raise"}`}
              >
                {f === "fan" ? "Fans" : f === "crew" ? "Stat crew" : "Everyone"}
              </button>
            ))}
          </div>
        }
      >
        {shown.length === 0 ? (
          <EmptyState message="No recent visits to show." />
        ) : (
          <div className="table-scroll relative overflow-x-auto">
            <table className="t-body w-full text-left">
              <thead>
                <tr>
                  <th scope="col" className="t-th py-2 pr-4">When</th>
                  <th scope="col" className="t-th py-2 pr-4">Page</th>
                  <th scope="col" className="t-th py-2">Who</th>
                </tr>
              </thead>
              <tbody>
                {shown.map((v) => (
                  <tr key={v.id} className="border-t border-line">
                    <td className="py-2 pr-4 whitespace-nowrap">{formatWhen(new Date(v.timestamp), now)}</td>
                    <td className="py-2 pr-4">{describePath(v.path)}</td>
                    <td className="py-2 text-muted">{v.viewType === "crew" ? "Stat crew" : "Fan"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </AdminSection>

      {/* The Live-Update Gate is a developer decision aid, not something the admin acts on: one collapsed section. */}
      <details className="border-t border-line py-5">
        <summary className="t-section cursor-pointer">Developer: live-update gate</summary>
        <div className="mt-3 space-y-3">
          <p className="t-body text-muted">
            Goal: 30 or more different fans open a box score within 24 hours of a game, in at least 5 games. {gateStatus.gamesMeetingThreshold} of {gateStatus.gamesTracked} tracked games
            have reached 30. Status: {gateStatus.gatePassed ? "passed" : "still evaluating"}. Peak for one game: {gateStatus.maxUniqueViewers} of {gateStatus.threshold}.
          </p>
          {gateStatus.gameBreakdown.length === 0 ? (
            <p className="t-body text-muted">No box score views recorded yet.</p>
          ) : (
            <ul>
              {gateStatus.gameBreakdown.slice(0, 5).map((g) => (
                <li key={g.gameId} className="flex flex-wrap items-center justify-between gap-2 border-t border-line py-2">
                  <span className="t-body">{teamName(g.sport, g.gender)} vs {g.opponent}</span>
                  <span className="t-body tabular-nums">{g.uniqueFanViewers} of 30 ({g.progressPct}%)</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </details>
    </AdminPage>
  );
}
