import { SkeletonPage, SkeletonTwoPane } from "@/components/admin/skeleton";

/** Shape of the Rosters page: team list on the left, roster on the right. */
export default function RostersLoading() {
  return (
    <SkeletonPage label="Loading rosters">
      <SkeletonTwoPane />
    </SkeletonPage>
  );
}
