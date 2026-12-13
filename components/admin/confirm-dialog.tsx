"use client";

import { useEffect, useId, useRef } from "react";
import { btn } from "./page-template";

/**
 * A confirmation pop-up built on the browser's native <dialog> element.
 * Native <dialog> gives us: Escape to close, the rest of the page made inert
 * while open, and focus returning to the button that opened it (the browser
 * restores focus to the previously focused element on close).
 *
 * The title must NAME the exact item ("Delete Boys Soccer vs Weston, Dec 13?")
 * and `consequence` says what will happen (plan Q. 11).
 */
export function ConfirmDialog({
  open,
  title,
  consequence,
  confirmLabel,
  destructive = false,
  busy = false,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  consequence?: string;
  confirmLabel: string;
  /** Uses the danger color. Only for destructive actions. */
  destructive?: boolean;
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId(); // unique per dialog, so many dialogs on one page never share an id

  // Open or close the native dialog whenever the `open` prop changes.
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onClose={onCancel}
      className="m-auto w-[min(92vw,28rem)] rounded-panel border border-line bg-panel p-0 text-fg shadow-xl backdrop:bg-black/40"
    >
      <div className="space-y-3 p-5">
        <h2 id={titleId} className="t-section">
          {title}
        </h2>
        {consequence ? <p className="t-body text-muted">{consequence}</p> : null}
        <div className="flex flex-wrap justify-end gap-2 pt-2">
          <button type="button" onClick={onCancel} className={`${btn.base} ${btn.secondary}`}>
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={busy}
            className={`${btn.base} ${destructive ? btn.danger : btn.primary}`}
          >
            {busy ? "Working…" : confirmLabel}
          </button>
        </div>
      </div>
    </dialog>
  );
}
