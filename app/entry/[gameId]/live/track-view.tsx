"use client";

import { atLimit, LIVE_ACTIONS, type ActionStyle, type LiveSport } from "@/config/live-actions";
import type { EntryPageAthlete } from "@/lib/db/entry-page-data";
import { cardStatusFor, countsFor, type Play } from "@/lib/entry/live-model";
import { buzz, cn } from "./ui";

/** Selected player: an athlete id, "?" for the Unknown player, or null for nobody. */
export type Selected = string | null;

export const displayNumber = (a: EntryPageAthlete) => (a.jerseyNumber === null ? "–" : String(a.jerseyNumber));

/** Who? The grid of player buttons. */
export function PlayerGrid({
  sport,
  roster,
  plays,
  selected,
  onSelect,
}: {
  sport: LiveSport;
  roster: EntryPageAthlete[];
  plays: readonly Play[];
  selected: Selected;
  onSelect: (id: string) => void;
}) {
  const hasGoalie = sport !== "basketball"; // basketball has no goalie
  return (
    <div className="grid grid-cols-4 content-start gap-2 lg:grid-cols-5">
      {roster.map((a) => {
        const status = cardStatusFor(sport, plays, a.id);
        const isSelected = selected === a.id;
        const goalie = hasGoalie && a.isGoalie;
        return (
          <button
            key={a.id}
            type="button"
            aria-pressed={isSelected}
            onClick={() => {
              buzz();
              onSelect(a.id);
            }}
            className={cn(
              "relative flex min-h-[60px] flex-col items-center justify-center rounded-xl border-2 text-fg transition-[transform,border-color,background-color,box-shadow] duration-150 [touch-action:manipulation] active:scale-[0.97]",
              isSelected ? "border-[#f08fb0] bg-[#2a1a24]" : goalie ? "border-[#1f4a4f] bg-[#10262b]" : "border-line bg-panel",
              status === "red" && "shadow-[0_0_0_2px_#c93a3a]",
              status === "yellow" && "shadow-[0_0_0_2px_#f5c542]",
            )}
          >
            {status !== "none" && (
              // a small card marker, so the color is not the only signal
              <i aria-hidden="true" className={cn("absolute left-1 top-1 h-[9px] w-[7px] rounded-[2px] lg:left-[5px] lg:top-[5px] lg:h-[11px] lg:w-2", status === "red" ? "bg-[#c93a3a]" : "bg-[#f5c542]")} />
            )}
            {goalie && (
              <i className={cn("absolute right-[3px] top-[3px] rounded-[5px] px-1 text-[8px] font-extrabold not-italic leading-[1.4] text-[#0b1220] transition-colors duration-150 lg:right-[5px] lg:top-1 lg:text-[10px]", isSelected ? "bg-[#f08fb0]" : "bg-[#5fd0c4]")}>GK</i>
            )}
            <b className={cn("text-[22px] font-extrabold leading-[1.1]", isSelected ? "text-[#f08fb0]" : goalie && "text-[#5fd0c4]")}>{displayNumber(a)}</b>
            <span className="max-w-full truncate px-1 text-xs text-muted">{a.lastName}</span>
          </button>
        );
      })}
      <button
        type="button"
        aria-pressed={selected === "?"}
        onClick={() => {
          buzz();
          onSelect("?");
        }}
        className={cn(
          "flex min-h-[60px] flex-col items-center justify-center rounded-xl border-2 border-dashed text-fg transition-[transform,border-color,background-color] duration-150 active:scale-[0.97]",
          selected === "?" ? "border-[#f08fb0] bg-[#2a1a24]" : "border-line bg-panel",
        )}
      >
        <b className="text-xl font-extrabold text-muted">?</b>
        <span className="text-xs text-muted">Unknown</span>
      </button>
    </div>
  );
}

const STYLE: Record<ActionStyle, string> = {
  plain: "border-track bg-raise text-fg active:bg-track",
  primary: "border-maroon bg-maroon text-white active:bg-[#84384f]", // the one loud button
  yellow: "border-[#f5c542] bg-[#f5c542] text-[#1a1400] active:bg-[#e0b02f] active:border-[#e0b02f]",
  red: "border-[#c93a3a] bg-[#c93a3a] text-white active:bg-[#a82f2f] active:border-[#a82f2f]",
  green: "border-[#1f8a5b] bg-[#1f8a5b] text-white active:bg-[#176b46] active:border-[#176b46]",
  warn: "border-[#f5b94a] bg-raise text-[#f5b94a] active:bg-track",
};
const HOVER: Record<ActionStyle, string> = {
  plain: "[@media(hover:hover)_and_(pointer:fine)]:hover:bg-track",
  primary: "[@media(hover:hover)_and_(pointer:fine)]:hover:bg-[#a9506f]",
  yellow: "[@media(hover:hover)_and_(pointer:fine)]:hover:bg-[#fadb78]",
  red: "[@media(hover:hover)_and_(pointer:fine)]:hover:bg-[#dc4a4a]",
  green: "[@media(hover:hover)_and_(pointer:fine)]:hover:bg-[#28a36d]",
  warn: "[@media(hover:hover)_and_(pointer:fine)]:hover:bg-track",
};

/** What? The action buttons. Shot buttons open the shot placer; a player at a limit gets a greyed button. */
export function ActionPad({
  sport,
  plays,
  selected,
  onAction,
}: {
  sport: LiveSport;
  plays: readonly Play[];
  selected: Selected;
  onAction: (key: string) => void;
}) {
  const counts = selected && selected !== "?" ? countsFor(plays, selected) : {};
  return (
    <div className="grid grid-cols-5 gap-1.5">
      {LIVE_ACTIONS[sport].map((a) => {
        const full = selected !== null && selected !== "?" && atLimit(sport, counts, a.key);
        return (
          <button
            key={a.key}
            type="button"
            disabled={full}
            onClick={() => onAction(a.key)}
            className={cn(
              "min-h-14 rounded-[14px] border-[1.5px] p-0.5 text-sm font-bold transition-[transform,background-color,opacity] duration-150 [touch-action:manipulation] active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-40",
              STYLE[a.style],
              !full && HOVER[a.style],
            )}
          >
            {a.label}
            {(full || a.asksLocation) && <small className="block text-[10px] font-semibold opacity-85">{full ? `max ${a.maxPerPlayer}` : "+ place"}</small>}
          </button>
        );
      })}
    </div>
  );
}
