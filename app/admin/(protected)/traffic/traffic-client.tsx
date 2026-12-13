"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type {
  TrafficSummary,
  VisitedTeamMetric,
  RecentViewItem,
  LiveUpdateGateStatus,
} from "@/lib/db/traffic";
import { formatDisplayDate } from "@/lib/game/format-date";

interface TrafficClientProps {
  summary: TrafficSummary;
  visitedTeams: VisitedTeamMetric[];
  recentViews: RecentViewItem[];
  gateStatus: LiveUpdateGateStatus;
}

export function TrafficClient({
  summary,
  visitedTeams,
  recentViews,
  gateStatus,
}: TrafficClientProps) {
  const router = useRouter();
  const [filter, setFilter] = useState<"all" | "fan" | "crew">("all");
  const [isRefreshing, setIsRefreshing] = useState(false);

  const filteredViews = recentViews.filter((view) => {
    if (filter === "all") return true;
    return view.viewType === filter;
  });

  const handleRefresh = async () => {
    setIsRefreshing(true);
    router.refresh();
    setTimeout(() => setIsRefreshing(false), 600);
  };

  return (
    <div className="space-y-8">
      {/* Top Header / Refresh Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="athletic-title text-2xl font-bold text-navy dark:text-white">
            Traffic & Analytics
          </h1>
          <p className="mt-1 text-sm text-gray-600 dark:text-gray-400">
            Privacy-safe telemetry distinguishing public fans from volunteer stat crew.
          </p>
        </div>
        <button
          onClick={handleRefresh}
          disabled={isRefreshing}
          className="inline-flex items-center gap-2 self-start rounded-lg border border-gray-300 bg-white px-3.5 py-2 text-xs font-semibold tracking-wider text-navy uppercase shadow-xs transition hover:bg-gray-50 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-200 dark:hover:bg-gray-700 disabled:opacity-50"
        >
          <span
            className={`h-3 w-3 rounded-full border-2 border-navy border-t-transparent dark:border-white ${
              isRefreshing ? "animate-spin" : ""
            }`}
          />
          {isRefreshing ? "Refreshing..." : "Refresh Data"}
        </button>
      </div>

      {/* Summary KPI Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-gray-100 bg-white p-5 shadow-xs dark:border-gray-800 dark:bg-gray-900">
          <p className="text-xs font-semibold tracking-wider text-gray-500 uppercase dark:text-gray-400">
            Total Views
          </p>
          <div className="mt-2 flex items-baseline justify-between">
            <span className="text-3xl font-extrabold text-navy dark:text-white">
              {summary.totalViews.toLocaleString()}
            </span>
            <span className="text-xs text-gray-500 dark:text-gray-400">
              {summary.uniqueVisitors.toLocaleString()} unique
            </span>
          </div>
          <div className="mt-3 flex gap-2 text-xs text-gray-600 dark:text-gray-400">
            <span>24h: {summary.viewsPast24h}</span>
            <span>·</span>
            <span>7d: {summary.viewsPast7d}</span>
            <span>·</span>
            <span>30d: {summary.viewsPast30d}</span>
          </div>
        </div>

        <div className="rounded-2xl border border-gray-100 bg-white p-5 shadow-xs dark:border-gray-800 dark:bg-gray-900">
          <p className="text-xs font-semibold tracking-wider text-navy uppercase dark:text-gray-300">
            Public Fan Views
          </p>
          <div className="mt-2 flex items-baseline justify-between">
            <span className="text-3xl font-extrabold text-navy dark:text-blue-400">
              {summary.fanViews.toLocaleString()}
            </span>
            <span className="rounded-full bg-blue-50 px-2.5 py-0.5 text-xs font-bold text-navy dark:bg-blue-950 dark:text-blue-300">
              {summary.fanPercentage}%
            </span>
          </div>
          <p className="mt-3 text-xs text-gray-500 dark:text-gray-400">
            Home, team schedules, box scores & search
          </p>
        </div>

        <div className="rounded-2xl border border-gray-100 bg-white p-5 shadow-xs dark:border-gray-800 dark:bg-gray-900">
          <p className="text-xs font-semibold tracking-wider text-maroon uppercase dark:text-maroon-light">
            Stat Crew Entries
          </p>
          <div className="mt-2 flex items-baseline justify-between">
            <span className="text-3xl font-extrabold text-maroon dark:text-red-400">
              {summary.crewViews.toLocaleString()}
            </span>
            <span className="rounded-full bg-maroon/10 px-2.5 py-0.5 text-xs font-bold text-maroon dark:bg-red-950 dark:text-red-300">
              {summary.crewPercentage}%
            </span>
          </div>
          <p className="mt-3 text-xs text-gray-500 dark:text-gray-400">
            PIN-protected game entry forms (/entry/*)
          </p>
        </div>

        <div className="rounded-2xl border border-gray-100 bg-white p-5 shadow-xs dark:border-gray-800 dark:bg-gray-900">
          <p className="text-xs font-semibold tracking-wider text-amber-700 uppercase dark:text-amber-400">
            Live-Update Gate Status
          </p>
          <div className="mt-2 flex items-baseline justify-between">
            <span className="text-3xl font-extrabold text-amber-800 dark:text-amber-300">
              {gateStatus.maxUniqueViewers} / {gateStatus.threshold}
            </span>
            <span
              className={`rounded-full px-2 py-0.5 text-xs font-bold ${
                gateStatus.gatePassed
                  ? "bg-green-100 text-green-800 dark:bg-green-950 dark:text-green-300"
                  : "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300"
              }`}
            >
              {gateStatus.gatePassed ? "Passed" : "Evaluating"}
            </span>
          </div>
          <p className="mt-3 text-xs text-gray-500 dark:text-gray-400">
            Peak unique fan viewers for a single game
          </p>
        </div>
      </div>

      {/* Live-Update Gate Tracking Card (TODOS.md evaluation) */}
      <section className="rounded-2xl border border-amber-200 bg-amber-50/50 p-6 shadow-xs dark:border-amber-900/40 dark:bg-amber-950/20">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-amber-200 pb-4 dark:border-amber-900/40">
          <div>
            <h2 className="font-display text-base font-semibold tracking-wider text-amber-900 uppercase dark:text-amber-200">
              Live In-Game Box Score Gate Evaluation
            </h2>
            <p className="mt-1 text-sm text-amber-800 dark:text-amber-300">
              Requirement: 30+ unique non-crew viewers visit box score within 24h of game.
            </p>
          </div>
          <div className="text-right">
            <span className="text-xs font-medium text-amber-900 dark:text-amber-200">
              {gateStatus.gamesMeetingThreshold} of {gateStatus.gamesTracked} games hit 30+ viewers
            </span>
          </div>
        </div>

        {gateStatus.gameBreakdown.length === 0 ? (
          <p className="mt-4 text-sm text-gray-600 dark:text-gray-400">
            No box score views recorded yet. Telemetry will automatically track fan views on game days.
          </p>
        ) : (
          <div className="mt-4 space-y-3">
            {gateStatus.gameBreakdown.slice(0, 5).map((game) => (
              <div
                key={game.gameId}
                className="rounded-xl border border-amber-200/60 bg-white p-3.5 shadow-xs dark:border-gray-800 dark:bg-gray-900"
              >
                <div className="flex items-center justify-between text-sm font-semibold text-navy dark:text-white">
                  <span>
                    {game.gender} {game.sport} vs {game.opponent}
                  </span>
                  <span className="font-mono text-xs text-gray-500 dark:text-gray-400">
                    {formatDisplayDate(game.date)}
                  </span>
                </div>
                <div className="mt-2 flex items-center gap-3">
                  <div className="h-2 flex-1 overflow-hidden rounded-full bg-gray-100 dark:bg-gray-800">
                    <div
                      className={`h-full rounded-full transition-[width] duration-300 ${
                        game.metThreshold ? "bg-green-600" : "bg-amber-500"
                      }`}
                      style={{ width: `${game.progressPct}%` }}
                    />
                  </div>
                  <span className="min-w-16 text-right font-mono text-xs font-bold text-navy dark:text-gray-200">
                    {game.uniqueFanViewers} / 30 ({game.progressPct}%)
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Most Visited Teams */}
      <section className="rounded-2xl border border-gray-100 bg-white p-4 shadow-xs sm:p-6 dark:border-gray-800 dark:bg-gray-900">
        <h2 className="font-display text-base font-semibold tracking-wider text-navy uppercase dark:text-white">
          Most Visited Teams
        </h2>
        <p className="mt-1 text-sm text-gray-600 dark:text-gray-400">
          Ranked by telemetry page views across team roster, schedule, and history pages.
        </p>

        {visitedTeams.length === 0 ? (
          <p className="mt-4 text-sm text-gray-500 dark:text-gray-400">
            No team page views recorded yet.
          </p>
        ) : (
          <div className="mt-4 overflow-x-auto overscroll-x-contain rounded-xl border border-gray-200 dark:border-gray-800">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-gray-200 bg-gray-50 text-xs font-semibold tracking-wider text-navy uppercase dark:border-gray-800 dark:bg-gray-800 dark:text-gray-200">
                <tr>
                  <th className="px-4 py-3">Team</th>
                  <th className="px-4 py-3">Season</th>
                  <th className="px-4 py-3 text-right">Views</th>
                  <th className="px-4 py-3 text-right">Share</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
                {visitedTeams.map((team) => (
                  <tr
                    key={team.teamId}
                    className="hover:bg-gray-50/50 dark:hover:bg-gray-800/40"
                  >
                    <td className="px-4 py-3 font-semibold text-navy capitalize dark:text-white">
                      {team.gender} {team.sport.replace("_", " ")}
                    </td>
                    <td className="px-4 py-3 text-gray-600 dark:text-gray-400">
                      {team.seasonLabel}
                    </td>
                    <td className="px-4 py-3 text-right font-mono font-bold text-navy dark:text-gray-200">
                      {team.viewCount.toLocaleString()}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-gray-500 dark:text-gray-400">
                      {team.percentage}%
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Recent Page Views with Filters */}
      <section className="rounded-2xl border border-gray-100 bg-white p-4 shadow-xs sm:p-6 dark:border-gray-800 dark:bg-gray-900">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-semibold tracking-wider text-navy uppercase dark:text-white">
              Recent Page Views
            </h2>
            <p className="mt-1 text-sm text-gray-600 dark:text-gray-400">
              Live stream of recent anonymous visits.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1 rounded-lg border border-gray-200 p-1 dark:border-gray-700">
            <button
              onClick={() => setFilter("all")}
              className={`min-h-10 rounded-md px-3 py-1 text-xs font-semibold tracking-wide uppercase transition ${
                filter === "all"
                  ? "bg-navy text-white shadow-xs dark:bg-maroon"
                  : "text-gray-600 hover:text-navy dark:text-gray-400 dark:hover:text-white"
              }`}
            >
              All ({recentViews.length})
            </button>
            <button
              onClick={() => setFilter("fan")}
              className={`min-h-10 rounded-md px-3 py-1 text-xs font-semibold tracking-wide uppercase transition ${
                filter === "fan"
                  ? "bg-navy text-white shadow-xs dark:bg-maroon"
                  : "text-gray-600 hover:text-navy dark:text-gray-400 dark:hover:text-white"
              }`}
            >
              Fan
            </button>
            <button
              onClick={() => setFilter("crew")}
              className={`min-h-10 rounded-md px-3 py-1 text-xs font-semibold tracking-wide uppercase transition ${
                filter === "crew"
                  ? "bg-navy text-white shadow-xs dark:bg-maroon"
                  : "text-gray-600 hover:text-navy dark:text-gray-400 dark:hover:text-white"
              }`}
            >
              Crew
            </button>
          </div>
        </div>

        {filteredViews.length === 0 ? (
          <p className="mt-4 text-sm text-gray-500 dark:text-gray-400">
            No page views match the selected filter.
          </p>
        ) : (
          <div className="mt-4 overflow-x-auto overscroll-x-contain rounded-xl border border-gray-200 dark:border-gray-800">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-gray-200 bg-gray-50 text-xs font-semibold tracking-wider text-navy uppercase dark:border-gray-800 dark:bg-gray-800 dark:text-gray-200">
                <tr>
                  <th className="px-4 py-3">Path</th>
                  <th className="px-4 py-3">Type</th>
                  <th className="px-4 py-3">Visitor Token</th>
                  <th className="px-4 py-3 text-right">Timestamp</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 font-mono text-xs dark:divide-gray-800">
                {filteredViews.map((view) => (
                  <tr
                    key={view.id}
                    className="hover:bg-gray-50/50 dark:hover:bg-gray-800/40"
                  >
                    <td className="px-4 py-3 font-semibold text-navy truncate max-w-xs dark:text-gray-200">
                      {view.path}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-bold uppercase ${
                          view.viewType === "crew"
                            ? "bg-maroon/10 text-maroon dark:bg-red-950 dark:text-red-300"
                            : "bg-blue-50 text-navy dark:bg-blue-950 dark:text-blue-300"
                        }`}
                      >
                        {view.viewType}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-gray-500 dark:text-gray-400">
                      {view.userAgentHash ? `${view.userAgentHash.slice(0, 10)}…` : "—"}
                    </td>
                    <td className="px-4 py-3 text-right text-gray-500 dark:text-gray-400">
                      {new Date(view.timestamp).toLocaleTimeString([], {
                        hour: "2-digit",
                        minute: "2-digit",
                        second: "2-digit",
                      })}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
