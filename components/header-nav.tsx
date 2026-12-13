"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Home, Info, Users } from "lucide-react";

const LINKS = [
  { href: "/", label: "Home", Icon: Home },
  { href: "/teams", label: "Teams", Icon: Users },
  { href: "/about", label: "About", Icon: Info },
] as const;

function isCurrent(pathname: string, href: string): boolean {
  if (href === "/") return pathname === "/";
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function HeaderNav() {
  const pathname = usePathname() ?? "/";
  return (
    // Phone: a tab bar pinned to the bottom of the screen. 820px and wider: inline in the header.
    <nav
      aria-label="Main"
      className="flex gap-1 max-[819px]:fixed max-[819px]:inset-x-0 max-[819px]:bottom-0 max-[819px]:z-40 max-[819px]:border-t max-[819px]:border-line max-[819px]:bg-bg max-[819px]:px-2 max-[819px]:pb-[env(safe-area-inset-bottom)]"
    >
      {LINKS.map((l) => {
        const current = isCurrent(pathname, l.href);
        return (
          <Link
            key={l.href}
            href={l.href}
            aria-current={current ? "page" : undefined}
            className={`press flex min-h-11 flex-1 flex-col items-center justify-center gap-0.5 rounded-ctl px-3.5 text-xs leading-none font-semibold max-[819px]:min-h-14 transition-colors min-[820px]:flex-none min-[820px]:flex-row min-[820px]:text-base min-[820px]:leading-normal ${
              current ? "text-fg hover:bg-panel" : "text-muted hover:bg-panel hover:text-fg"
            }`}
          >
            <l.Icon size={28} aria-hidden="true" className="min-[820px]:hidden" />
            {l.label}
          </Link>
        );
      })}
    </nav>
  );
}
