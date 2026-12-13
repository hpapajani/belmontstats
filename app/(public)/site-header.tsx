import Link from "next/link";
import { Logo } from "@/components/logo";
import { ThemeToggle } from "@/components/theme-toggle";
import { HeaderNav } from "@/components/header-nav";
import { HeaderSearch } from "@/components/header-search";
import { AdminLink } from "./admin-link";

/**
 * Sticky site header. Phone: brand and theme toggle, then the search box,
 * then the nav. 820px and wider: one row (brand, search, nav, toggle).
 */
export function SiteHeader() {
  return (
    <header className="sticky top-0 z-30 bg-bg pt-[env(safe-area-inset-top)]">
      <div className="mx-auto grid max-w-5xl grid-cols-[1fr_auto] items-center gap-x-2.5 gap-y-1.5 px-4 pt-2.5 pb-1.5 min-[820px]:grid-cols-[auto_minmax(0,1fr)_auto_auto] min-[820px]:gap-x-4">
        <Link
          href="/"
          className="flex min-h-11 min-w-0 items-center text-fg"
          aria-label="Belmont Stats home"
        >
          <Logo size={36} />
        </Link>
        <div className="flex items-center gap-2 min-[820px]:order-4">
          <AdminLink />
          <ThemeToggle />
        </div>
        <HeaderSearch />
        <div className="max-[819px]:contents min-[820px]:order-3 min-[820px]:col-span-1">
          <HeaderNav />
        </div>
      </div>
    </header>
  );
}
