"use client";

import { useState } from "react";
import { ChevronDown, ChevronUp } from "lucide-react";
import { GameCard, type GameCardData } from "@/components/game-card";
import type { SportName } from "@/config/school.config";

/**
 * Displays the last 12 games by default, with a "Full schedule" tab so
 * visitors can view the entire season schedule for every team and season.
 */
export function ScheduleSection({
  previewGames,
  allGames,
  sport,
}: {
  previewGames: GameCardData[];
  allGames: GameCardData[];
  sport: SportName;
}) {
  const [expanded, setExpanded] = useState(false);
  const displayedGames = expanded ? allGames : previewGames;

  const tab = (active: boolean) =>
    `min-h-10 rounded-full px-4 py-1.5 text-[0.9375rem] font-semibold tabular-nums transition-colors sm:min-h-11 ${
      active ? "bg-fg text-bg" : "text-muted hover:text-fg"
    }`;

  return (
    <>
      {allGames.length > 0 && (
        <div
          role="tablist"
          aria-label="Schedule view"
          className="mt-2 inline-flex max-w-full flex-wrap gap-0.5 rounded-full bg-raise p-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={!expanded}
            onClick={() => setExpanded(false)}
            className={tab(!expanded)}
          >
            Last 12 games
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={expanded}
            onClick={() => setExpanded(true)}
            className={tab(expanded)}
          >
            Full schedule ({allGames.length})
          </button>
        </div>
      )}

      {displayedGames.length === 0 ? (
        <p className="mt-3 text-muted">No games yet this season.</p>
      ) : (
        <ul className="mt-1 divide-y divide-line">
          {displayedGames.map((g) => (
            <GameCard key={g.gameId} game={g} sport={sport} />
          ))}
        </ul>
      )}

      {allGames.length > previewGames.length && (
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className="mt-1 flex min-h-11 items-center gap-1 text-[0.9375rem] font-semibold text-link hover:underline"
        >
          {expanded ? (
            <>
              Show less <ChevronUp size={14} />
            </>
          ) : (
            <>
              See full schedule <ChevronDown size={14} />
            </>
          )}
        </button>
      )}
    </>
  );
}
