import Link from "next/link";
import { SportIconBadge } from "@/components/sport-icon-badge";
import { formatOpponentName, formatSportLabel } from "@/lib/game/labels";
import type { Gender, SportName } from "@/config/school.config";
import { formatDisplayDate } from "@/lib/game/format-date";

export interface UpcomingGameItem {
  gameId: string;
  teamId: string;
  sport: SportName;
  gender: Gender;
  opponent: string;
  homeAway: "home" | "away";
  date: string;
}

interface UpcomingScheduleProps {
  games: UpcomingGameItem[];
}

export function UpcomingSchedule({ games }: UpcomingScheduleProps) {
  if (games.length === 0) {
    return (
      <section className="rounded-panel bg-panel p-4 text-sm text-muted">
        No upcoming games on the schedule.
      </section>
    );
  }

  return (
    <section className="min-w-0 rounded-panel bg-panel px-4 pt-3.5 pb-3">
      <div className="mb-1.5 flex items-baseline justify-between gap-3">
        <h2 className="text-[1.0625rem] font-bold">Upcoming games</h2>
        <Link
          href="/teams"
          className="inline-flex min-h-11 items-center text-[0.9375rem] font-semibold text-link hover:underline"
        >
          All teams
        </Link>
      </div>

      <ul>
        {games.map((g) => (
          <li
            key={g.gameId}
            className="flex min-h-14 items-center gap-3 border-t border-line py-2 text-sm first:border-t-0"
          >
            <SportIconBadge sport={g.sport} gender={g.gender} size="sm" />
            <div className="min-w-0 flex-1">
              <Link
                href={`/team/${g.teamId}`}
                className="block truncate font-semibold text-fg hover:underline"
              >
                {formatSportLabel(g.sport, g.gender)}
              </Link>
              <p className="truncate text-muted">
                {g.homeAway === "home" ? "vs." : "@"}{" "}
                {formatOpponentName(g.opponent)}
              </p>
            </div>
            <div className="flex shrink-0 flex-col items-end">
              <span className="font-semibold tabular-nums">{formatDisplayDate(g.date)}</span>
              <Link
                href={`/box-score/${g.gameId}`}
                className="inline-flex min-h-6 items-center text-[0.8125rem] font-semibold text-link hover:underline"
              >
                Game details
              </Link>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
