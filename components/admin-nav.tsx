"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Menu, X } from "lucide-react";

/**
 * Persistent admin nav bar. From 640px wide the full link row shows in the header;
 * below that it collapses to a hamburger that opens the same links in a native
 * `<dialog>`. A native dialog gives Escape-to-close and makes the page behind it
 * inert, but it does NOT wrap Tab back to the start on its own, so `handleDialogKeyDown`
 * adds that wrap-around by hand (the focus trap, FR-045).
 *
 * Badges: a link may carry a count (`badge`, shown only when above zero) or a "needs a
 * look" dot (`attention`). Both also have text for screen readers (`badgeLabel`),
 * so meaning is never carried by color alone.
 */
export interface AdminNavLink {
  href: string;
  label: string;
  /** Count shown next to the label. Hidden when 0 or missing. */
  badge?: number;
  /** Spoken description of the badge, e.g. "2 games today". */
  badgeLabel?: string;
  /** Shows a "●" (a working sync source is failing or stale). */
  attention?: boolean;
}

const VIEW_SITE_LABEL = "View public site";

function LinkBody({ link }: { link: AdminNavLink }) {
  return (
    <>
      {link.label}
      {link.badge ? (
        <span className="ml-1.5 rounded-chip bg-white/20 px-1.5 text-xs tabular-nums" aria-hidden="true">
          {link.badge}
        </span>
      ) : null}
      {link.attention ? (
        <span className="ml-1.5 text-xs" aria-hidden="true">
          ●
        </span>
      ) : null}
      {link.badgeLabel && (link.badge || link.attention) ? (
        <span className="sr-only">, {link.badgeLabel}</span>
      ) : null}
    </>
  );
}

export function AdminNav({
  links,
  logoutAction,
}: {
  links: AdminNavLink[];
  logoutAction: () => Promise<void>;
}) {
  const pathname = usePathname();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);

  function openMenu() {
    setOpen(true);
    dialogRef.current?.showModal();
  }

  function closeMenu() {
    setOpen(false);
    dialogRef.current?.close();
  }

  /** Manual Tab-wrap focus trap — see the component doc comment above. */
  function handleDialogKeyDown(e: React.KeyboardEvent<HTMLDialogElement>) {
    if (e.key !== "Tab" || !dialogRef.current) {
      return;
    }
    const focusable = dialogRef.current.querySelectorAll<HTMLElement>("button, a[href]");
    if (focusable.length === 0) {
      return;
    }
    const first = focusable[0]!;
    const last = focusable[focusable.length - 1]!;
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  }

  const isActive = (href: string) => pathname.startsWith(href);

  // White text on the navy bar is far above 3:1; the current page also gets a white underline.
  const barButton =
    "inline-flex min-h-11 items-center rounded-ctl border border-white/60 px-3 text-white transition hover:bg-white/10";

  return (
    <>
      <nav aria-label="Admin" className="t-button hidden flex-1 flex-wrap items-center justify-between gap-x-5 gap-y-1 sm:flex">
        <ul className="flex flex-wrap items-center gap-x-5">
          {links.map((link) => (
            <li key={link.href}>
              <Link
                href={link.href}
                aria-current={isActive(link.href) ? "page" : undefined}
                className={`inline-flex min-h-11 items-center border-b-2 transition ${
                  isActive(link.href)
                    ? "border-white text-white"
                    : "border-transparent text-white/85 hover:text-white"
                }`}
              >
                <LinkBody link={link} />
              </Link>
            </li>
          ))}
        </ul>
        <div className="flex items-center gap-3">
          <Link href="/" className="inline-flex min-h-11 items-center text-white/85 underline-offset-4 hover:text-white hover:underline">
            {VIEW_SITE_LABEL}
          </Link>
          <form action={logoutAction}>
            <button type="submit" className={barButton}>
              Log out
            </button>
          </form>
        </div>
      </nav>

      <button
        type="button"
        onClick={openMenu}
        aria-label="Open menu"
        aria-expanded={open}
        aria-controls="admin-nav-menu"
        className="ml-auto flex h-11 w-11 shrink-0 items-center justify-center rounded-ctl text-white sm:hidden"
      >
        <Menu size={22} />
      </button>

      <dialog
        id="admin-nav-menu"
        ref={dialogRef}
        onClose={() => setOpen(false)}
        onKeyDown={handleDialogKeyDown}
        className="fixed inset-x-0 top-0 z-50 m-0 mt-0 w-full max-w-none border-b-2 border-team bg-navy p-0 pt-[env(safe-area-inset-top)] text-white shadow-xl backdrop:bg-black/40"
      >
        <div className="flex items-center justify-between px-4 py-3">
          <span className="t-button text-white/85">Menu</span>
          <button
            type="button"
            onClick={closeMenu}
            aria-label="Close menu"
            className="flex h-11 w-11 items-center justify-center rounded-ctl text-white"
          >
            <X size={22} />
          </button>
        </div>
        <nav aria-label="Admin menu" className="t-button flex flex-col px-2 pb-2">
          {links.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              onClick={closeMenu}
              aria-current={isActive(link.href) ? "page" : undefined}
              className={`flex min-h-11 items-center rounded-ctl px-3 transition ${
                isActive(link.href) ? "bg-white/15 text-white underline" : "text-white/85 hover:bg-white/10 hover:text-white"
              }`}
            >
              <LinkBody link={link} />
            </Link>
          ))}
          <Link
            href="/"
            onClick={closeMenu}
            className="flex min-h-11 items-center rounded-ctl px-3 text-white/85 hover:bg-white/10 hover:text-white"
          >
            {VIEW_SITE_LABEL}
          </Link>
          <form action={logoutAction} className="mt-2 border-t border-white/20 pt-2">
            <button type="submit" className={`${barButton} w-full`}>
              Log out
            </button>
          </form>
        </nav>
      </dialog>
    </>
  );
}
