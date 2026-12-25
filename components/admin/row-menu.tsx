"use client";

import { useEffect, useId, useRef, useState } from "react";
import { MoreHorizontal } from "lucide-react";

export interface RowMenuItem {
  label: string;
  onSelect?: () => void;
  /** Makes the item a plain link instead of a button. */
  href?: string;
  /** Draws the item in the danger color (destructive actions only). */
  danger?: boolean;
}

/**
 * The "⋯" menu. A button opens a list of items. Keyboard: Enter/Space opens, Arrow keys move,
 * Escape closes and puts focus back on the "⋯" button, Tab leaves. Clicking elsewhere closes it.
 * Python analogy: a dropdown built from a list of (label, callback) pairs.
 */
export function RowMenu({ label, items }: { label: string; items: RowMenuItem[] }) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuId = useId();

  // Close when the user clicks anywhere outside the menu.
  useEffect(() => {
    if (!open) return;
    function onDown(e: MouseEvent) {
      if (!wrapRef.current?.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open]);

  // Move focus to the first item when the menu opens.
  useEffect(() => {
    if (open) wrapRef.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus();
  }, [open]);

  function onKeyDown(e: React.KeyboardEvent) {
    const items = [...(wrapRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [])];
    const i = items.indexOf(document.activeElement as HTMLElement);
    if (e.key === "Escape") {
      e.preventDefault();
      setOpen(false);
      buttonRef.current?.focus();
    } else if (e.key === "ArrowDown" && items.length) {
      e.preventDefault();
      items[(i + 1) % items.length]?.focus();
    } else if (e.key === "ArrowUp" && items.length) {
      e.preventDefault();
      items[(i - 1 + items.length) % items.length]?.focus();
    }
  }

  const itemClass = (danger?: boolean) =>
    `t-body flex min-h-11 w-full items-center px-4 text-left hover:bg-raise ${danger ? "text-danger" : "text-fg"}`;

  return (
    <div ref={wrapRef} className="relative" onKeyDown={onKeyDown}>
      <button
        ref={buttonRef}
        type="button"
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={menuId}
        onClick={() => setOpen((o) => !o)}
        className="flex h-11 w-11 items-center justify-center rounded-ctl text-muted hover:bg-raise hover:text-fg"
      >
        <MoreHorizontal size={18} aria-hidden="true" />
      </button>
      {open && (
        <div id={menuId} role="menu" aria-label={label} className="absolute right-0 z-20 mt-1 w-52 overflow-hidden rounded-tile border border-line bg-panel py-1 shadow-lg">
          {items.map((item) =>
            item.href ? (
              <a key={item.label} role="menuitem" href={item.href} className={itemClass(item.danger)} onClick={() => setOpen(false)}>
                {item.label}
              </a>
            ) : (
              <button
                key={item.label}
                type="button"
                role="menuitem"
                className={itemClass(item.danger)}
                onClick={() => {
                  setOpen(false);
                  item.onSelect?.();
                }}
              >
                {item.label}
              </button>
            ),
          )}
        </div>
      )}
    </div>
  );
}
