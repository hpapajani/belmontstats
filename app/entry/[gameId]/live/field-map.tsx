"use client";

import type { ReactNode, RefObject } from "react";
import type { LiveSport } from "@/config/live-actions";
import { FIELD_ART, FIELD_VIEWBOX, MARKER_COLOR, MARKER_RADIUS } from "./field-art";
import type { Play } from "@/lib/entry/live-model";

/**
 * A shot map: the field drawing plus markers on top.
 *
 * `zoom` shrinks the markers as you zoom in, so they keep the same size on screen
 * (relative to the map they get smaller). `viewBoxRef` is the SVG element the zoom hook controls.
 */
export function FieldMap({
  sport,
  svgRef,
  plays,
  zoom = 1,
  numberFor,
  pickedId,
  ariaLabel,
  className = "",
  children,
}: {
  sport: LiveSport;
  svgRef?: RefObject<SVGSVGElement | null>;
  plays: readonly Play[];
  zoom?: number;
  /** Jersey number to print in a marker ("?" for Unknown). */
  numberFor: (athleteId: string | null) => string;
  pickedId?: string | null;
  ariaLabel: string;
  className?: string;
  /** Extra drawing on top, such as the pointer being placed. */
  children?: ReactNode;
}) {
  const [, , w, h] = FIELD_VIEWBOX[sport];
  const r = MARKER_RADIUS[sport] / zoom;
  return (
    <svg
      ref={svgRef}
      role="img"
      aria-label={ariaLabel}
      // touch-action: none lets us handle pinch and drag ourselves instead of the browser scrolling the page
      className={`block h-auto w-full touch-none rounded-2xl ${className}`}
      style={{ aspectRatio: `${w}/${h}` }}
    >
      {/* Fixed pictures we wrote ourselves, never user data, so this is safe. */}
      <g dangerouslySetInnerHTML={{ __html: FIELD_ART[sport] }} />
      {plays
        .filter((p) => p.x !== null && p.y !== null)
        .map((p) => (
          <g key={p.id} data-play-id={p.id} style={{ cursor: "pointer" }}>
            <circle
              cx={p.x!}
              cy={p.y!}
              r={r}
              fill={MARKER_COLOR[p.type] ?? "#c4cde0"}
              stroke={p.id === pickedId ? "#fff" : "#0b1220"}
              strokeWidth={p.id === pickedId ? r * 0.35 : r * 0.22}
            />
            <text x={p.x!} y={p.y! + r * 0.38} fontSize={r * 1.1} textAnchor="middle" fill="#0b1220" fontWeight={800}>
              {numberFor(p.athleteId)}
            </text>
          </g>
        ))}
      {children}
    </svg>
  );
}

/** The small picture of one play's location, shown in the Plays list so a wrong play is easy to spot. */
export function FieldThumb({ sport, play, number }: { sport: LiveSport; play: Play; number: string }) {
  const [bx, by, w, h] = FIELD_VIEWBOX[sport];
  const r = MARKER_RADIUS[sport] * 1.7;
  return (
    <svg role="img" aria-label="Where this play happened" viewBox={`${bx} ${by} ${w} ${h}`} className="block h-auto w-[84px] rounded-lg" style={{ aspectRatio: `${w}/${h}` }}>
      <g dangerouslySetInnerHTML={{ __html: FIELD_ART[sport] }} />
      <circle cx={play.x!} cy={play.y!} r={r} fill={MARKER_COLOR[play.type] ?? "#c4cde0"} stroke="#0b1220" strokeWidth={r * 0.22} />
      <text x={play.x!} y={play.y! + r * 0.38} fontSize={r * 1.1} textAnchor="middle" fill="#0b1220" fontWeight={800}>
        {number}
      </text>
    </svg>
  );
}
