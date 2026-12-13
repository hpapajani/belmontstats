"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Menu, X } from "lucide-react";

/**
 * Persistent admin nav bar (FR-040, FR-044, FR-045, T010): desktop shows
 * the full horizontal link row inline in the header; mobile collapses to
 * a hamburger toggle that opens the same links in a `<dialog>`, reusing
 * the native `<dialog>` element for Escape-to-close and for making the
 * rest of the page inert (unclickable/untabbable) while open — the same
 * pattern `EditGameButton`/`RevokePinButton` already use. Native
 * `<dialog>` does NOT, on its own, wrap Tab back into itself once focus
 * reaches the last focusable element inside it — Tab instead escapes to
 * the browser's own UI (confirmed via a Playwright test that caught this
 * during Human Review Gate 2's manual-verification pass). The
 * `onKeyDown` handler below adds that wrap-around explicitly, which is
 * what FR-045's "focus-trap" requirement actually needs.
 */
export interface AdminNavLink {
  href: string;
  label: string;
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
    const focusable =
      dialogRef.current.querySelectorAll<HTMLElement>("button, a[href]");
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

  return (
    <>
      <nav className="font-sans hidden items-center gap-5 text-sm font-semibold lg:flex">
        {links.map((link) => (
          <Link
            key={link.href}
            href={link.href}
            className={`border-b-2 py-1 transition ${
              isActive(link.href)
                ? "border-maroon text-white"
                : "border-transparent text-gray-300 hover:text-maroon-light"
            }`}
          >
            {link.label}
          </Link>
        ))}
        <form action={logoutAction}>
          <button
            type="submit"
            className="min-h-10 rounded-lg border border-gray-500 px-3 py-1.5 text-gray-300 transition hover:border-gray-300 hover:text-white"
          >
            Log out
          </button>
        </form>
      </nav>

      <button
        type="button"
        onClick={openMenu}
        aria-label="Open menu"
        aria-expanded={open}
        aria-controls="admin-nav-menu"
        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-white lg:hidden"
      >
        <Menu size={22} />
      </button>

      <dialog
        id="admin-nav-menu"
        ref={dialogRef}
        onClose={() => setOpen(false)}
        onKeyDown={handleDialogKeyDown}
        className="fixed inset-x-0 top-0 z-50 m-0 mt-0 w-full max-w-none border-b-2 border-maroon bg-navy p-0 pt-[env(safe-area-inset-top)] text-white backdrop:bg-black/40"
      >
        <div className="flex items-center justify-between px-4 py-3">
          <span className="text-sm font-semibold text-gray-300">
            Menu
          </span>
          <button
            type="button"
            onClick={closeMenu}
            aria-label="Close menu"
            className="flex h-11 w-11 items-center justify-center rounded-lg text-white"
          >
            <X size={22} />
          </button>
        </div>
        <nav className="flex flex-col px-2 pb-2 text-sm font-semibold">
          {links.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              onClick={closeMenu}
              className={`flex min-h-11 items-center rounded-lg px-3 transition ${
                isActive(link.href)
                  ? "bg-navy-light text-white"
                  : "text-gray-300 hover:bg-navy-light hover:text-white"
              }`}
            >
              {link.label}
            </Link>
          ))}
          <form
            action={logoutAction}
            className="mt-2 border-t border-white/10 pt-2"
          >
            <button
              type="submit"
              className="flex min-h-11 w-full items-center rounded-lg border border-gray-500 px-3 text-gray-300 transition hover:border-gray-300 hover:text-white"
            >
              Log out
            </button>
          </form>
        </nav>
      </dialog>
    </>
  );
}
