import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AdminPage, btn } from "@/components/admin/page-template";
import { Banner } from "@/components/admin/banner";
import { previewMerge } from "@/lib/db/athlete-merge";
import { isUuid } from "@/lib/http/uuid";
import { RecordNotFoundError } from "@/lib/errors";
import { MergeScreen } from "./merge-screen";

export const metadata: Metadata = { title: "Merge athletes · Admin" };
export const dynamic = "force-dynamic";

/** /admin/athletes/[athleteId]/merge?with=<otherAthleteId>: side-by-side comparison, then a confirmed merge. */
export default async function MergePage({
  params,
  searchParams,
}: {
  params: Promise<{ athleteId: string }>;
  searchParams: Promise<{ with?: string }>;
}) {
  const { athleteId } = await params;
  const { with: otherId } = await searchParams;
  if (!isUuid(athleteId) || !isUuid(otherId)) notFound();

  // "A" is the athlete whose page you came from, "B" is the one you chose to compare.
  let preview;
  try {
    preview = await previewMerge(athleteId, otherId);
  } catch (error) {
    if (error instanceof RecordNotFoundError) notFound();
    return (
      <AdminPage title="Merge athletes">
        <Banner variant="danger" title={error instanceof Error ? error.message : "Could not compare these athletes"} />
        <Link href={`/admin/athletes/${athleteId}`} className={`${btn.base} ${btn.secondary} mt-4`}>Back</Link>
      </AdminPage>
    );
  }

  return (
    <AdminPage title="Merge athletes" action={<Link href={`/admin/athletes/${athleteId}`} className={`${btn.base} ${btn.quiet}`}>Back to {preview.survivor.firstName} {preview.survivor.lastName}</Link>}>
      <MergeScreen preview={preview} />
    </AdminPage>
  );
}
