import Link from "next/link";
import { redirect } from "next/navigation";
import { hasValidAdminSession } from "@/lib/auth/admin-session";
import { Logo } from "@/components/logo";
import { AdminNav, type AdminNavLink } from "@/components/admin-nav";
import { logoutAction } from "@/app/admin/logout/actions";
import { getAdminAttentionCounts } from "@/lib/db/admin-attention";

/**
 * Builds the nav links with their badges. A badge shows only when its count is above zero,
 * so a calm admin sees none. (`AdminNav` hides zero counts.)
 */
function buildNavLinks(c: Awaited<ReturnType<typeof getAdminAttentionCounts>> | null): AdminNavLink[] {
  return [
    { href: "/admin/games", label: "Games", badge: c?.gamesToday, badgeLabel: `${c?.gamesToday} ${c?.gamesToday === 1 ? "game" : "games"} today` },
    { href: "/admin/rosters", label: "Rosters", badge: c?.teamsWithoutRosters, badgeLabel: `${c?.teamsWithoutRosters} ${c?.teamsWithoutRosters === 1 ? "team needs" : "teams need"} a roster` },
    { href: "/admin/sync", label: "Sync", attention: (c?.failingSyncs ?? 0) > 0, badgeLabel: "a source needs attention" },
    { href: "/admin/traffic", label: "Traffic" },
    { href: "/admin/backfill-review", label: "Match names", badge: c?.namesNeedingReview, badgeLabel: `${c?.namesNeedingReview} ${c?.namesNeedingReview === 1 ? "name needs" : "names need"} review` },
  ];
}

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
  // If the database is briefly unreachable the badges are simply left out; the page itself reports the error.
  const counts = await getAdminAttentionCounts().catch(() => null);
  return (
    <>
      <header className="border-b-2 border-maroon bg-navy px-4 py-2 text-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-6 gap-y-1">
          <Link
            href="/admin"
            aria-label="Admin home"
            className="flex min-h-11 min-w-0 shrink items-center gap-3 transition hover:opacity-90"
          >
            <Logo size={32} />
            <span className="t-button border-l border-white/40 pl-3">Admin</span>
          </Link>
          <AdminNav links={buildNavLinks(counts)} logoutAction={logoutAction} />
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-8">{children}</main>
    </>
  );
}
