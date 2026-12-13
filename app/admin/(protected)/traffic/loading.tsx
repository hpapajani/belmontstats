import { SkeletonBlock, SkeletonPage, SkeletonSection } from "@/components/admin/skeleton";

/** Shape of the Traffic page: headline numbers, a trend chart, then lists. */
export default function TrafficLoading() {
  return (
    <SkeletonPage label="Loading traffic">
      <SkeletonBlock className="h-9 w-72" />
      <SkeletonBlock className="h-40 w-full" />
      <SkeletonSection rows={4} />
    </SkeletonPage>
  );
}
