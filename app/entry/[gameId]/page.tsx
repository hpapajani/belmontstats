import Link from "next/link";
import { notFound } from "next/navigation";
import { hasValidAdminSession } from "@/lib/auth/admin-session";
import { AUTO_SYNCED_SPORTS } from "@/config/school.config";
import { getEntryPageData } from "@/lib/db/entry-page-data";
import { Logo } from "@/components/logo";
import { EntryForm } from "./entry-form";
import { LiveScreen } from "./live/live-screen";
import { PostGameScreen } from "./post-game/post-game-screen";
import { isLiveSport } from "@/config/live-actions";
import { formatDisplayDate } from "@/lib/game/format-date";

export default async function EntryPage({
  params,
  searchParams,
}: {
  params: Promise<{ gameId: string }>;
  searchParams: Promise<{ form?: string }>;
}) {
  const { gameId } = await params;
  const { form } = await searchParams;
  // Admin override: a signed-in admin reaches the entry screen for ANY game, with no code.
  const isAdmin = await hasValidAdminSession();
  const data = await getEntryPageData(gameId, isAdmin);
  if (!data) {
    notFound();
  }

  // Players in jersey-number order (players without a number go last).
  const roster = [...data.roster].sort(
    (a, b) => (a.jerseyNumber ?? 999) - (b.jerseyNumber ?? 999) || a.lastName.localeCompare(b.lastName),
  );

  // Soccer, field hockey, lacrosse, ice hockey and basketball use the live screen.
  // "?form=postgame" opens the new dark post-game form (tile grid + steppers).
  // "?form=classic" still opens the old post-game form, as a fallback until the new one has been used in real games.
  const live = isLiveSport(data.sport);
  if (isLiveSport(data.sport) && form === "postgame") {
    return <PostGameScreen gameId={data.gameId} sport={data.sport} shape={data.shape} opponent={data.opponent} roster={roster} defaultName={isAdmin ? "Admin" : undefined} />;
  }
  if (isLiveSport(data.sport) && form !== "classic") {
    return <LiveScreen gameId={data.gameId} sport={data.sport} opponent={data.opponent} roster={roster} defaultName={isAdmin ? "Admin" : undefined} />;
  }

  // Desktop ("lg:" = screens 1024px wide and up, the same switch point the live screen uses):
  // the page is exactly one screen tall (h-dvh) and never scrolls (overflow-hidden). It is a
  // column (flex-col): the navy header and the title card keep their natural height, and <main>
  // stretches (flex-1) to fill whatever height is left. The form inside then decides which of its
  // parts scrolls on its own (usually the list of players). On phones none of the "lg:" classes
  // apply, so the page scrolls normally like before.
  return (
    <div className="lg:flex lg:h-dvh lg:flex-col lg:overflow-hidden">
      <header className="border-b-2 border-maroon bg-navy px-4 py-3 text-white lg:shrink-0 lg:py-2">
        <Link
          href="/"
          aria-label="Return to Belmont Stats home"
          className="inline-flex transition hover:opacity-90"
        >
          <Logo size={32} />
        </Link>
      </header>
      {/* min-h-0 lets <main> be shorter than its content (by default a flex item refuses to
          shrink below its content), which is what allows an inner list to scroll instead of the page. */}
      <main className="mx-auto max-w-4xl space-y-4 px-4 py-6 lg:flex lg:min-h-0 lg:w-full lg:flex-1 lg:flex-col lg:gap-3 lg:space-y-0 lg:py-3">
        <div className="rounded-2xl border border-gray-100 bg-white p-6 shadow-sm lg:flex lg:shrink-0 lg:flex-wrap lg:items-baseline lg:gap-x-4 lg:px-5 lg:py-3">
          <h1 className="athletic-title text-xl font-bold text-navy">
            Enter stats vs. {data.opponent}
          </h1>
          <p className="mt-1 text-sm text-gray-500 lg:mt-0">{formatDisplayDate(data.date)}</p>
          {live && (
            <Link href={`/entry/${data.gameId}`} className="mt-2 inline-block text-sm text-maroon underline lg:mt-0">
              Use live tracking instead
            </Link>
          )}
        </div>
        {isAdmin && AUTO_SYNCED_SPORTS.has(data.sport) && (
          <p className="text-sm text-muted">
            A later sync will add results but won&apos;t replace what you enter.
          </p>
        )}
        <EntryForm
          isAdmin={isAdmin}
          gameId={data.gameId}
          shape={data.shape}
          sport={data.sport}
          roster={roster}
        />
      </main>
    </div>
  );
}
