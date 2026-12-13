import Link from "next/link";
import { SportIconBadge } from "@/components/sport-icon-badge";
import { formatOpponentName, formatSportLabel } from "@/lib/game/labels";
import type { Gender, SportName } from "@/config/school.config";
import { formatDisplayDate } from "@/lib/game/format-date";

export interface RecentResultItem {
  gameId: string;
  teamId: string;
  sport: SportName;
  gender: Gender;
  opponent: string;
  homeAway: "home" | "away";
  date: string;
  teamScore: number | null;
  opponentScore: number | null;
}

interface RecentResultsStripProps {
  results: RecentResultItem[];
}

/** Score cards in a horizontal rail. The winner's row is bold, the loser's is muted. */
export function RecentResultsStrip({ results }: RecentResultsStripProps) {
  if (results.length === 0) {
    return (
      <section className="rounded-panel bg-panel p-4 text-sm text-muted">
        No completed game scores recorded yet this season.
      </section>
    );
  }

  return (
    <section className="rounded-panel bg-panel px-4 pt-3.5 pb-4">
      <div className="mb-2 flex items-baseline justify-between gap-3">
        <h2 className="text-[1.0625rem] font-bold">Recent results</h2>
        <span className="text-sm text-muted">Last {results.length} games</span>
      </div>

      <div className="flex snap-x gap-2.5 overflow-x-auto overscroll-x-contain pb-0.5">
        {results.map((res) => {
          const hasScore = res.teamScore !== null && res.opponentScore !== null;
          const us = res.teamScore ?? 0;
          const them = res.opponentScore ?? 0;
          const usLost = hasScore && us < them;
          const themLost = hasScore && them < us;

          return (
            <Link
              key={res.gameId}
              href={`/box-score/${res.gameId}`}
              aria-label={`${formatSportLabel(res.sport, res.gender)} ${
                res.homeAway === "home" ? "vs." : "at"
              } ${formatOpponentName(res.opponent)}${
                hasScore ? `, ${us} to ${them}` : ""
              }, ${formatDisplayDate(res.date)}`}
              className="grid min-h-11 w-[212px] shrink-0 snap-start gap-1 rounded-[14px] bg-raise px-3 pt-2.5 pb-3 transition-colors hover:bg-track"
            >
              <span className="flex items-center justify-between gap-2 text-[0.8125rem] text-muted">
                <span className="flex min-w-0 items-center gap-1.5">
                  <SportIconBadge
                    sport={res.sport}
                    gender={res.gender}
                    size="sm"
                  />
                  <span className="truncate">
                    {formatSportLabel(res.sport, res.gender)}
                  </span>
                </span>
                <span className="shrink-0 rounded-full bg-track px-2 py-0.5 text-xs font-bold text-fg">
                  Final
                </span>
              </span>
              <span
                className={`grid grid-cols-[1fr_auto] items-center gap-2 ${
                  usLost ? "text-muted" : ""
                }`}
              >
                <b className={`truncate ${usLost ? "font-medium" : "font-bold"}`}>
                  Belmont
                </b>
                <span className="text-xl font-extrabold tabular-nums">
                  {hasScore ? us : "-"}
                </span>
              </span>
              <span
                className={`grid grid-cols-[1fr_auto] items-center gap-2 ${
                  themLost ? "text-muted" : ""
                }`}
              >
                <b className={`truncate ${themLost ? "font-medium" : "font-bold"}`}>
                  {formatOpponentName(res.opponent)}
                </b>
                <span className="text-xl font-extrabold tabular-nums">
                  {hasScore ? them : "-"}
                </span>
              </span>
              <span className="text-[0.8125rem] text-muted">{formatDisplayDate(res.date)}</span>
            </Link>
          );
        })}
      </div>
    </section>
  );
}
