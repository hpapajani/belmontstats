"use client";

import { useEffect, useId, useRef, useState } from "react";
import { toast } from "sonner";
import { btn } from "./page-template";
import { crewMessage, groupCode } from "@/lib/admin/game-label";

/**
 * The ONE crew-code panel used everywhere (Games rows, Add game, the edit dialog).
 * Shows the 6-digit code large and grouped, with "Copy code" and "Copy crew message".
 *
 * Two ways to fill it:
 *  - `pin` given: show that code (just issued or replaced, so we already know it).
 *  - `pin` not given: ask the server for it ("Show code"). Works only with an admin session.
 *
 * Built on a native <dialog>, so Escape closes it, the page behind is inert, and focus goes
 * back to the button that opened it.
 */
export interface CodePanelGame {
  gameId: string;
  team: string;
  opponent: string;
  date: string;
  startTime?: string | null;
  eventName?: string | null;
}

export function CodePanel({
  open,
  game,
  title,
  pin: knownPin,
  onClose,
  onReplace,
}: {
  open: boolean;
  game: CodePanelGame;
  /** Dialog heading, e.g. "Crew code · Boys Soccer vs Weston, Sun Dec 13, 4:00 PM". */
  title: string;
  /** A code we already have (just issued). Leave out to fetch it with "Show code". */
  pin?: string | null;
  onClose: () => void;
  /** Offered when the stored code cannot be shown (it predates encrypted storage). */
  onReplace?: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [pin, setPin] = useState<string | null>(knownPin ?? null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Open or close the native dialog when `open` changes.
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  // Each time the panel opens, use the known code or fetch it.
  useEffect(() => {
    if (!open) return;
    setError(null);
    if (knownPin) {
      setPin(knownPin);
      return;
    }
    setPin(null);
    setLoading(true);
    fetch(`/api/admin/games/${game.gameId}/code`, { cache: "no-store" })
      .then(async (res) => {
        const body = await res.json();
        if (!res.ok) throw new Error(body.message ?? "Could not load the code");
        if (body.pin) setPin(body.pin);
        else setError(body.revoked ? "This code is turned off." : "This code can't be shown. Replace it to get a new one.");
      })
      .catch((e: unknown) => setError(e instanceof Error ? e.message : "Could not load the code"))
      .finally(() => setLoading(false));
  }, [open, knownPin, game.gameId]);

  async function copy(text: string, what: string) {
    try {
      await navigator.clipboard.writeText(text);
      toast.success(`${what} copied`);
    } catch {
      toast.error(`Could not copy the ${what.toLowerCase()}. Select it and copy by hand.`);
    }
  }

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onClose={onClose}
      className="m-auto w-[min(92vw,30rem)] rounded-panel border border-line bg-panel p-0 text-fg shadow-xl backdrop:bg-black/40"
    >
      <div className="space-y-4 p-5">
        <h2 id={titleId} className="t-section">
          {title}
        </h2>
        <div className="py-2 text-center" aria-live="polite">
          {loading && <p className="t-body text-muted">Loading the code…</p>}
          {pin && (
            // The code is read digit by digit by screen readers thanks to the spaced text.
            <p className="t-code" aria-label={`Crew code ${pin.split("").join(" ")}`}>
              {groupCode(pin)}
            </p>
          )}
          {error && <p role="alert" className="t-body text-danger">{error}</p>}
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" disabled={!pin} onClick={() => pin && copy(pin, "Code")} className={`${btn.base} ${btn.secondary}`}>
            Copy code
          </button>
          <button
            type="button"
            disabled={!pin}
            onClick={() => pin && copy(crewMessage(game, pin, window.location.origin), "Crew message")}
            className={`${btn.base} ${btn.secondary}`}
          >
            Copy crew message
          </button>
        </div>
        <p className="t-label">Anyone with this code can enter stats for this game.</p>
        <div className="flex flex-wrap justify-end gap-2">
          {error && onReplace && (
            <button type="button" onClick={onReplace} className={`${btn.base} ${btn.secondary}`}>
              Replace code
            </button>
          )}
          <button type="button" onClick={onClose} className={`${btn.base} ${btn.primary}`}>
            Done
          </button>
        </div>
      </div>
    </dialog>
  );
}
