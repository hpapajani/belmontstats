"use client";

import { useRef, useState } from "react";
import { LIVE_ACTIONS, type LiveSport } from "@/config/live-actions";
import type { Play } from "@/lib/entry/live-model";
import { MARKER_COLOR } from "./field-art";
import { FieldMap } from "./field-map";
import { useMapZoom, type OnePointer } from "./use-map-zoom";
import { cn, ZoomControls } from "./ui";

/** The Shots page: every shot placed so far, read only. Tap a marker to see the play (and remove it if it is wrong). */
export function ShotsView({
  sport,
  plays,
  numberFor,
  nameFor,
  labelFor,
  onRemove,
}: {
  sport: LiveSport;
  plays: readonly Play[];
  numberFor: (id: string | null) => string;
  nameFor: (id: string | null) => string;
  labelFor: (type: string) => string;
  onRemove: (id: string) => void;
}) {
  const [filter, setFilter] = useState<string>("all"); // "all", an athlete id, or "?" for Unknown
  const [pickedId, setPickedId] = useState<string | null>(null);
  const moved = useRef(0); // how far the finger travelled: a drag must not count as a tap on a marker
  const handlers = useRef<OnePointer>({});
  const zoom = useMapZoom(sport, handlers, true);
  handlers.current = {
    down: () => {
      moved.current = 0;
    },
    move: (_e, dx, dy) => {
      moved.current += Math.abs(dx) + Math.abs(dy);
      zoom.panBy(dx, dy); // one finger or the mouse drags the map around when zoomed in
    },
  };

  const shots = plays.filter((p) => p.x !== null && p.y !== null);
  const key = (p: Play) => p.athleteId ?? "?";
  const shown = filter === "all" ? shots : shots.filter((p) => key(p) === filter);
  const shooters = [...new Set(shots.map(key))];
  const picked = plays.find((p) => p.id === pickedId);
  const legend = LIVE_ACTIONS[sport].filter((a) => a.asksLocation);

  return (
    <div>
      <div className="mb-2 flex items-start gap-2">
        <div className="flex min-w-0 flex-1 gap-1.5 overflow-x-auto pb-0.5" aria-label="Show one player's shots">
          {[["all", `All ${shots.length}`], ...shooters.map((id) => [id, numberFor(id === "?" ? null : id)])].map(([id, label]) => (
            <button
              key={id}
              type="button"
              aria-pressed={filter === id}
              onClick={() => {
                setFilter(filter === id ? "all" : id!);
                setPickedId(null);
              }}
              className={cn(
                "min-h-11 min-w-12 flex-none rounded-[10px] border-2 px-3 font-extrabold transition-colors duration-150",
                filter === id ? "border-[#f08fb0] bg-[#2a1a24] text-[#f08fb0]" : "border-line bg-panel text-fg",
              )}
            >
              {label}
            </button>
          ))}
        </div>
        <ZoomControls label={zoom.zoomLabel} canIn={zoom.canZoomIn} canOut={zoom.canZoomOut} onIn={() => zoom.zoomIn()} onOut={zoom.zoomOut} />
      </div>
      <div
        className="mx-auto max-w-md"
        onClick={(e) => {
          const g = (e.target as Element).closest("[data-play-id]");
          if (moved.current > 6) {
            moved.current = 0;
            return;
          }
          if (g) setPickedId(g.getAttribute("data-play-id"));
        }}
      >
        <FieldMap sport={sport} svgRef={zoom.svgRef} plays={shown} zoom={zoom.zoom} numberFor={numberFor} pickedId={pickedId} ariaLabel="All shots so far" />
      </div>
      <div className="mx-0.5 mt-2.5 flex flex-wrap gap-x-3.5 gap-y-1.5 text-[13px] text-muted">
        {legend.map((a) => (
          <span key={a.key} className="inline-flex items-center gap-1.5">
            <i className="inline-block h-2.5 w-2.5 rounded-full" style={{ background: MARKER_COLOR[a.key] }} />
            {a.label}
          </span>
        ))}
      </div>
      <div className="mx-0.5 mt-2.5 flex min-h-[52px] items-center justify-between gap-2 text-[15px] font-semibold">
        {picked ? (
          <>
            <span>
              {nameFor(picked.athleteId)}: {labelFor(picked.type)} at {new Date(picked.occurredAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}
            </span>
            <button
              type="button"
              onClick={() => {
                onRemove(picked.id);
                setPickedId(null);
              }}
              className="min-h-11 rounded-[10px] border border-track bg-panel px-3.5 font-bold"
            >
              Remove
            </button>
          </>
        ) : (
          <span className="font-medium text-muted">{shots.length ? "Tap a marker to see the play." : "No shots placed yet."}</span>
        )}
      </div>
    </div>
  );
}
