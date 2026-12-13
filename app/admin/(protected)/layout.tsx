import Link from "next/link";
import { redirect } from "next/navigation";
import { hasValidAdminSession } from "@/lib/auth/admin-session";
import { Logo } from "@/components/logo";
import { AdminNav, type AdminNavLink } from "@/components/admin-nav";
import { logoutAction } from "@/app/admin/logout/actions";

/**
 * FR-041: the 4 new admin capabilities resolve to 2 routes (Rosters,
 * Sync), not 4 — added here once their routes exist (US2/US7's T022,
 * US8's T065), not all at once.
 */
const ADMIN_NAV_LINKS: AdminNavLink[] = [
  { href: "/admin/games", label: "Games" },
  { href: "/admin/rosters", label: "Rosters" },
  { href: "/admin/sync", label: "Sync" },
  { href: "/admin/traffic", label: "Traffic" },
  { href: "/admin/backfill-review", label: "Backfill Review" },
];

/**
 * Wraps every admin route except /admin/login (a sibling outside this
 * route group) — guarding the login page against itself would infinite-
 * redirect. Route groups don't affect the URL: /admin/games still resolves
 * via app/admin/(protected)/games/page.tsx.
 */
export default async function ProtectedAdminLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const validSession = await hasValidAdminSession();
  if (!validSession) {
    redirect("/admin/login");
  }
  return (
    <>
      <header className="border-b-2 border-maroon bg-navy px-4 py-3 text-white">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-4">
          <Link
            href="/"
            aria-label="Return to Belmont Stats home"
            className="min-w-0 shrink transition hover:opacity-90"
          >
            <Logo size={32} />
          </Link>
          <AdminNav links={ADMIN_NAV_LINKS} logoutAction={logoutAction} />
        </div>
      </header>
      <main className="mx-auto max-w-5xl space-y-6 px-4 py-8">{children}</main>
    </>
  );
}
