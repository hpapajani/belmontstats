import { SkeletonBlock, SkeletonPage, SkeletonSection } from "@/components/admin/skeleton";

/** Shape of the Match names page: header counts, then two sections of rows. */
export default function MatchNamesLoading() {
  return (
    <SkeletonPage label="Loading names to match">
      <SkeletonBlock className="h-6 w-80" />
      <SkeletonSection rows={3} />
      <SkeletonSection rows={3} />
    </SkeletonPage>
  );
}
