import type { Metadata } from "next";
import { AdminPage } from "@/components/admin/page-template";
import { EmptyState } from "@/components/admin/empty-state";
import { listPendingAthletes } from "@/lib/db/backfill-review";
import { formatSportLabel } from "@/lib/game/labels";
import { BackfillReviewList } from "./backfill-review-list";

export const metadata: Metadata = { title: "Match names · Admin" };
export const dynamic = "force-dynamic";

/**
 * Match names (this folder is still called backfill-review so old links keep working).
 * Athlete names a historical results import found that match nobody on a roster are held in
 * `game_pending_result` until an admin matches each one to a real athlete or ignores it.
 */
export default async function MatchNamesPage() {
  const groups = await listPendingAthletes();

  return (
    <AdminPage title="Match names">
      {groups.length === 0 ? (
        <EmptyState message="Nothing pending review right now." />
      ) : (
        <BackfillReviewList groups={groups.map((g) => ({ ...g, sportLabel: formatSportLabel(g.sport, g.gender) }))} />
      )}
    </AdminPage>
  );
}
