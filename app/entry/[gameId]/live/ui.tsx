"use client";

import { useEffect, type ReactNode } from "react";

/** Joins class names, skipping the empty ones: cn("a", false, "b") -> "a b". */
export const cn = (...parts: (string | false | null | undefined)[]) => parts.filter(Boolean).join(" ");

/** A tiny haptic tap on phones that support it. */
export const buzz = () => {
  if (typeof navigator !== "undefined") navigator.vibrate?.(8);
};

export const EASE_DRAWER = "cubic-bezier(0.32,0.72,0,1)";

/**
 * A sheet that slides up from the bottom on a phone (and is a centered card on a laptop),
 * with a dimmed backdrop. Tapping the backdrop or pressing Escape closes it.
 *
 * Motion (from the design review): the backdrop fades in over 200 ms and out over 140 ms; the panel
 * glides in over 320 ms and out over 220 ms with a drawer curve. Closing is always quicker than opening.
 * With "reduce motion" on, nothing slides: it only fades.
 */
export function Sheet({ open, onClose, label, children }: { open: boolean; onClose: () => void; label: string; children: ReactNode }) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  return (
    <div
      className="fixed inset-0 z-40 flex items-end justify-center lg:items-center"
      // visibility flips after the fade so a closed sheet cannot be tapped or tabbed into
      style={{ visibility: open ? "visible" : "hidden", transition: `visibility 0s linear ${open ? "0s" : "220ms"}` }}
      aria-hidden={!open}
    >
      <button
        type="button"
        aria-label="Close"
        tabIndex={open ? 0 : -1}
        onClick={onClose}
        className="absolute inset-0 bg-[rgba(5,8,15,0.6)] motion-reduce:transition-opacity"
        style={{ opacity: open ? 1 : 0, transition: `opacity ${open ? 200 : 140}ms cubic-bezier(0.23,1,0.32,1)` }}
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={label}
        className="relative max-h-[88vh] w-full max-w-xl overflow-y-auto rounded-t-3xl border border-line bg-panel p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] shadow-2xl lg:rounded-3xl motion-reduce:!transform-none"
        style={{
          transform: open ? "none" : "translateY(105%)",
          opacity: 1,
          transition: `transform ${open ? 320 : 220}ms ${EASE_DRAWER}`,
        }}
      >
        {children}
      </div>
    </div>
  );
}

export const BIG_BUTTON =
  "mt-2.5 min-h-[52px] w-full rounded-2xl bg-maroon px-4 text-base font-bold text-white transition-transform duration-150 active:scale-[0.98] disabled:cursor-not-allowed disabled:bg-raise disabled:text-muted";
export const GHOST_BUTTON =
  "mt-2 min-h-[48px] w-full rounded-2xl border-[1.5px] border-track bg-transparent px-4 text-base font-bold text-fg transition-transform duration-150 active:scale-[0.98]";

/** The magnifier controls, kept in a toolbar row ABOVE the map so they never cover it. */
export function ZoomControls({ label, canIn, canOut, onIn, onOut }: { label: string; canIn: boolean; canOut: boolean; onIn: () => void; onOut: () => void }) {
  const icon = (minus: boolean) => (
    <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
      <circle cx="10.5" cy="10.5" r="6.5" />
      <path d="M15.5 15.5 L21 21" />
      <path d={minus ? "M8 10.5 H13" : "M8 10.5 H13 M10.5 8 V13"} />
    </svg>
  );
  const button = "inline-flex min-h-[44px] min-w-[48px] items-center justify-center rounded-xl border-2 border-line bg-panel text-fg transition-transform duration-150 active:scale-[0.97] disabled:opacity-40";
  return (
    <div className="flex flex-none items-center gap-1.5">
      {/* hidden (not removed) at 1x, so the toolbar does not jump */}
      <button type="button" aria-label="Zoom out" onClick={onOut} className={cn(button, !canOut && "invisible")}>
        {icon(true)}
      </button>
      <output className="min-w-11 text-center text-[13px] font-extrabold text-muted">{label}</output>
      <button type="button" aria-label="Zoom in" onClick={onIn} disabled={!canIn} className={button}>
        {icon(false)}
      </button>
    </div>
  );
}
