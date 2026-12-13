"use client";

import type { LiveSport } from "@/config/live-actions";
import type { Play } from "@/lib/entry/live-model";
import { FieldThumb } from "./field-map";
import { cn } from "./ui";

/** The Plays list, newest first. Every play with a map position shows a small map, so a wrong play is easy to spot. */
export function PlaysView({
  sport,
  plays,
  queuedIds,
  numberFor,
  surnameFor,
  labelFor,
  onRemove,
}: {
  sport: LiveSport;
  plays: readonly Play[];
  queuedIds: ReadonlySet<string>;
  numberFor: (id: string | null) => string;
  surnameFor: (id: string | null) => string;
  labelFor: (type: string) => string;
  onRemove: (id: string) => void;
}) {
  if (plays.length === 0) {
    return (
      <div className="px-6 py-14 text-center leading-normal text-muted">
        <strong className="mb-1 block text-[17px] text-fg">No plays yet</strong>
        Plays you record show up here, newest first.
      </div>
    );
  }
  return (
    <ul>
      {[...plays].reverse().map((p) => {
        const queued = queuedIds.has(p.id);
        const who = p.athleteId === null ? "Unknown" : `#${numberFor(p.athleteId)}`;
        return (
          <li key={p.id} className="grid grid-cols-[1fr_84px_44px] items-center gap-2.5 border-b border-line py-2">
            <div>
              <time className="text-[13px] text-muted">{new Date(p.occurredAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}</time>
              <strong className="block text-base">
                {who} {labelFor(p.type)}
              </strong>
              <small className="text-[13px] text-muted">{surnameFor(p.athleteId)}</small>
              <br />
              <span className={cn("mt-0.5 inline-block rounded-full px-2 py-0.5 text-xs font-bold", queued ? "bg-[#33260c] text-[#f5b94a]" : "bg-[#0f2a1d] text-[#3ccf7f]")}>{queued ? "Queued" : "Saved"}</span>
            </div>
            {p.x !== null && p.y !== null ? <FieldThumb sport={sport} play={p} number={p.athleteId === null ? "?" : numberFor(p.athleteId)} /> : <div className="w-[84px] text-center text-xs text-muted">No location</div>}
            <button type="button" aria-label={`Remove ${who} ${labelFor(p.type)}`} onClick={() => onRemove(p.id)} className="h-11 w-11 rounded-[10px] border border-track bg-panel text-lg transition-transform duration-150 active:scale-[0.97]">
              {"✕"}
            </button>
          </li>
        );
      })}
    </ul>
  );
}
