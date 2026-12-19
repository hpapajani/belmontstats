import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AdminPage } from "@/components/admin/page-template";
import { findLikelyDuplicates, getAthleteDetail } from "@/lib/db/athlete-admin";
import { getMergeHistory } from "@/lib/db/athlete-merge";
import { isUuid } from "@/lib/http/uuid";
import { AthleteEditor, type HistoryLine } from "./athlete-editor";

export const metadata: Metadata = { title: "Athlete · Admin" };
export const dynamic = "force-dynamic";

/**
 * /admin/athletes/[athleteId]: edit one athlete (name, class year, photos, nicknames), preview their
 * public profile, find duplicates, merge, and undo a merge. The server loads the data; the editor
 * (a client component) handles the typing.
 */
export default async function AthleteAdminPage({ params }: { params: Promise<{ athleteId: string }> }) {
  const { athleteId } = await params;
  if (!isUuid(athleteId)) notFound();
  const detail = await getAthleteDetail(athleteId);
  if (!detail) notFound();

  const [duplicates, logs] = await Promise.all([findLikelyDuplicates(athleteId), getMergeHistory(athleteId)]);
  // Only the newest merge that hasn't been undone offers an Undo button.
  const newestUndoable = logs.find((l) => !l.undoneAt)?.id;
  const history: HistoryLine[] = logs.map((l) => ({
    id: l.id,
    text: `Merged ${l.loserName} into ${l.survivorName} on ${l.createdAt.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}.`,
    undone: l.undoneAt !== null,
    canUndo: l.id === newestUndoable,
  }));

  return (
    <AdminPage title={`${detail.firstName} ${detail.lastName}`}>
      <p className="t-label -mt-3 mb-2 flex flex-wrap items-center gap-x-1">
        <Link className="inline-flex min-h-11 items-center text-link hover:underline" href="/admin/rosters">Rosters</Link> / {detail.firstName} {detail.lastName}
        {detail.classYear ? ` · Class of ${detail.classYear}` : ""}
        {detail.isHidden ? " · Hidden from public site" : ""}
      </p>
      <AthleteEditor detail={detail} duplicates={duplicates} history={history} />
    </AdminPage>
  );
}
