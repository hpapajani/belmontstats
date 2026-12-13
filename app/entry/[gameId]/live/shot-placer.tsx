"use client";

import { useRef, useState } from "react";
import type { LiveSport } from "@/config/live-actions";
import { FIELD_BOUNDS, MARKER_RADIUS } from "./field-art";
import { FieldMap } from "./field-map";
import { useMapZoom, type OnePointer } from "./use-map-zoom";
import { BIG_BUTTON, GHOST_BUTTON, Sheet, ZoomControls, buzz } from "./ui";

/**
 * The shot placer. It opens by itself when a shot button is pressed.
 * Touch the field and a pointer appears just ABOVE your fingertip (so your finger never hides it);
 * drag to adjust; then Save. "Save without location" records the play with no map position.
 *
 * The parent gives this component a new `key` every time it opens, so it always starts clean
 * (no old pointer, zoomed fully out).
 */
export function ShotPlacer({
  open,
  sport,
  title,
  onSave,
  onCancel,
}: {
  open: boolean;
  sport: LiveSport;
  title: string;
  onSave: (location: { x: number; y: number } | null) => void;
  onCancel: () => void;
}) {
  const [pending, setPending] = useState<{ x: number; y: number } | null>(null);
  const handlers = useRef<OnePointer>({});
  const zoom = useMapZoom(sport, handlers);

  /** Moves the pointer to where the finger or mouse is. */
  const place = (e: PointerEvent) => {
    const p = zoom.toField(e.clientX, e.clientY);
    const lift = e.pointerType === "touch" ? (MARKER_RADIUS[sport] * 2.6) / zoom.zoom : 0; // sits above a fingertip
    const [minX, minY, maxX, maxY] = FIELD_BOUNDS[sport];
    setPending({
      x: Math.round(Math.min(maxX, Math.max(minX, p.x)) * 10) / 10,
      y: Math.round(Math.min(maxY, Math.max(minY, p.y - lift)) * 10) / 10,
    });
  };
  handlers.current = {
    down: (e, svg) => {
      svg.setPointerCapture(e.pointerId);
      if (!e.shiftKey) {
        place(e);
        buzz();
      }
    },
    // One finger (or the mouse) moves the pointer; Shift + drag pans on a computer, two fingers pan on a phone.
    move: (e, dx, dy) => (e.shiftKey ? zoom.panBy(dx, dy) : place(e)),
  };

  const r = (MARKER_RADIUS[sport] * 1.25) / zoom.zoom;
  return (
    <Sheet open={open} onClose={onCancel} label="Place the shot">
      <div className="flex items-start justify-between gap-2.5">
        <div>
          <h2 className="mb-1 text-lg font-bold">{title}</h2>
          <p className="mb-2 text-[13px] text-muted">Touch where the shot was taken. Drag to adjust. Pinch, or use the + and − buttons, to zoom.</p>
        </div>
        <ZoomControls label={zoom.zoomLabel} canIn={zoom.canZoomIn} canOut={zoom.canZoomOut} onIn={() => zoom.zoomIn(pending)} onOut={zoom.zoomOut} />
      </div>
      <FieldMap sport={sport} svgRef={zoom.svgRef} plays={[]} zoom={zoom.zoom} numberFor={() => ""} ariaLabel="Field. Touch where the shot was taken.">
        {pending && (
          <g>
            <circle cx={pending.x} cy={pending.y} r={r} fill="none" stroke="#fff" strokeWidth={r * 0.22} />
            <circle cx={pending.x} cy={pending.y} r={r * 0.25} fill="#fff" />
          </g>
        )}
      </FieldMap>
      <button type="button" className={BIG_BUTTON} disabled={!pending} onClick={() => pending && onSave(pending)}>
        Save {title.split(" by ")[0]}
      </button>
      <button type="button" className={GHOST_BUTTON} onClick={() => onSave(null)}>
        Save without location
      </button>
      <button type="button" className={GHOST_BUTTON} onClick={onCancel}>
        Cancel
      </button>
    </Sheet>
  );
}
