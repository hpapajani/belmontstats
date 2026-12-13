import { SkeletonBlock, SkeletonPage, SkeletonRows, SkeletonSection } from "@/components/admin/skeleton";

/** Shape of the Games page: filters, then a few sections of rows. */
export default function GamesLoading() {
  return (
    <SkeletonPage label="Loading games">
      <SkeletonBlock className="h-11 w-full max-w-xl" />
      <SkeletonSection rows={2} />
      <SkeletonSection rows={3} />
      <SkeletonRows count={5} />
    </SkeletonPage>
  );
}
