import { listPendingAthletes } from "@/lib/db/backfill-review";
import { formatSportLabel } from "@/lib/game/labels";
import { BackfillReviewList } from "./backfill-review-list";

export const dynamic = "force-dynamic";

/**
 * Founder decision 2026-09-14 (Gate 4 finding): the 2025-26 historical
 * teams a Athletic.net backfill attaches results to have no
 * roster at all (FR-008 scoped roster entry to current teams only), so
 * every reported athlete name is unmatched. Rather than silently drop
 * that data or auto-create Athlete records with no human review, each
 * unmatched name is held in `game_pending_result`
 * (`lib/db/backfill-review.ts`) until an admin resolves it here.
 */
export default async function BackfillReviewPage() {
  const groups = await listPendingAthletes();

  return (
    <>
      <h1 className="athletic-title text-2xl font-bold text-navy">
        Backfill Review
      </h1>
      <p className="text-sm text-gray-500">
        Athlete names a historical results backfill (Athletic.net) found
        with no matching roster entry. Confirm to create a real athlete and
        attach their results, or ignore.
      </p>

      {groups.length === 0 ? (
        <section className="rounded-2xl border border-gray-100 bg-white p-6 shadow-sm">
          <p className="text-gray-500">Nothing pending review right now.</p>
        </section>
      ) : (
        <BackfillReviewList
          groups={groups.map((g) => ({
            ...g,
            sportLabel: formatSportLabel(g.sport, g.gender),
          }))}
        />
      )}
    </>
  );
}
