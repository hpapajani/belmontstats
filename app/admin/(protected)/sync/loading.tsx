import { SkeletonPage, SkeletonRows } from "@/components/admin/skeleton";

/** Shape of the Sync page: one row per source. */
export default function SyncLoading() {
  return (
    <SkeletonPage label="Loading sync status">
      <SkeletonRows count={3} />
    </SkeletonPage>
  );
}
