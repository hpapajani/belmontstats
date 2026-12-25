import Link from "next/link";
import type { GameCardData } from "@/components/game-card";
import { formatOpponentName } from "@/lib/game/labels";
import { formatDisplayDate } from "@/lib/game/format-date";

const RESULT_STYLE = {
  win: "text-win",
  loss: "text-loss",
  tie: "text-muted",
  none: "text-muted",
} as const;

function resultLetter(
  teamScore: number | null,
  opponentScore: number | null,
): { letter: string; kind: keyof typeof RESULT_STYLE } {
  if (teamScore === null || opponentScore === null) {
    return { letter: "-", kind: "none" };
  }
  if (teamScore > opponentScore) return { letter: "W", kind: "win" };
  if (teamScore < opponentScore) return { letter: "L", kind: "loss" };
  return { letter: "T", kind: "tie" };
}

/**
 * design-overhaul follow-up: the "full schedule" expanded view's row,
 * one line per game with no status pill or edit control, so a full season
 * (20-30+ games) stays scannable.
 */
export function CompactGameRow({ game }: { game: GameCardData }) {
  const { letter, kind } = resultLetter(game.teamScore, game.opponentScore);
  return (
    <li>
      <Link
        href={`/box-score/${game.gameId}`}
        className="flex min-h-11 items-center gap-3 border-t border-line py-2.5 text-sm transition-colors hover:bg-raise/60"
      >
        <span className="w-20 shrink-0 text-xs text-muted tabular-nums">
          {formatDisplayDate(game.date)}
        </span>
        <span
          className={`w-4 shrink-0 text-center text-xs font-extrabold ${RESULT_STYLE[kind]}`}
        >
          {letter}
        </span>
        <span className="min-w-0 flex-1 truncate font-semibold text-fg">
          vs. {formatOpponentName(game.opponent)} ({game.homeAway})
        </span>
        {game.teamScore !== null && game.opponentScore !== null && (
          <span className="shrink-0 text-xs font-semibold text-muted tabular-nums">
            {game.teamScore}-{game.opponentScore}
          </span>
        )}
      </Link>
    </li>
  );
}
