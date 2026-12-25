import Link from "next/link";
import type { GameStatus } from "@/lib/game/effective-status";
import type { SportName } from "@/config/school.config";
import { formatOpponentName } from "@/lib/game/labels";
import { StatusPill } from "@/components/status-pill";
import { EditGameButton } from "@/components/edit-game-button";
import { formatDisplayDate } from "@/lib/game/format-date";

export interface GameCardData {
  gameId: string;
  opponent: string;
  date: string;
  homeAway: "home" | "away";
  status: GameStatus;
  teamScore: number | null;
  opponentScore: number | null;
}

/** Green and red mean win and loss only. Checked against WCAG AA in both themes. */
const RESULT_STYLE = {
  win: "bg-win/15 text-win",
  loss: "bg-loss/15 text-loss",
  tie: "bg-raise text-muted",
  none: "bg-raise text-muted",
} as const;

function resultLetter(
  teamScore: number | null,
  opponentScore: number | null,
): {
  letter: string;
  kind: keyof typeof RESULT_STYLE;
} {
  if (teamScore === null || opponentScore === null) {
    return { letter: "-", kind: "none" };
  }
  if (teamScore > opponentScore) return { letter: "W", kind: "win" };
  if (teamScore < opponentScore) return { letter: "L", kind: "loss" };
  return { letter: "T", kind: "tie" };
}

/**
 * The house convention for list-row UI (003-v3-roadmap/design-overhaul,
 * FR-002): three structurally separate flex children (result, info,
 * actions) so text and controls can never wrap into each other. Only the
 * info block's text wraps.
 */
export function GameCard({
  game,
  sport,
}: {
  game: GameCardData;
  sport: SportName;
}) {
  const { letter, kind } = resultLetter(game.teamScore, game.opponentScore);

  return (
    <li className="flex items-stretch gap-3 py-3">
      <div
        className={`flex w-12 shrink-0 flex-col items-center justify-center rounded-tile text-lg font-extrabold ${RESULT_STYLE[kind]}`}
      >
        {letter}
        {game.teamScore !== null && game.opponentScore !== null && (
          <span className="text-xs font-semibold">
            {game.teamScore}-{game.opponentScore}
          </span>
        )}
      </div>
      <Link
        href={`/box-score/${game.gameId}`}
        className="min-w-0 flex-1 text-sm hover:underline"
      >
        <span className="block font-semibold text-fg">
          vs. {formatOpponentName(game.opponent)} ({game.homeAway})
        </span>
        <span className="text-muted">{formatDisplayDate(game.date)}</span>
      </Link>
      <div className="flex shrink-0 items-center gap-2">
        {game.status !== "awaiting_stats" && <StatusPill status={game.status} />}
        <EditGameButton
          gameId={game.gameId}
          status={game.status}
          sport={sport}
        />
      </div>
    </li>
  );
}
