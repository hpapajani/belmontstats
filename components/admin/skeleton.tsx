/**
 * Skeleton primitives: gray placeholder shapes shown while a page loads.
 * Each page's loading.tsx combines these to match that page's real layout.
 */
export function SkeletonBlock({ className = "" }: { className?: string }) {
  return <div aria-hidden="true" className={`animate-pulse rounded-tile bg-raise ${className}`} />;
}

/** Page wrapper that tells screen readers the page is loading. */
export function SkeletonPage({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div role="status" aria-busy="true" aria-label={label} className="space-y-6">
      <SkeletonBlock className="h-7 w-48" />
      {children}
    </div>
  );
}

/** A stack of table-like rows. */
export function SkeletonRows({ count = 6 }: { count?: number }) {
  return (
    <div className="space-y-2">
      {Array.from({ length: count }).map((_, i) => (
        <SkeletonBlock key={i} className="h-11 w-full" />
      ))}
    </div>
  );
}

/** Heading plus rows: one section. */
export function SkeletonSection({ rows = 3 }: { rows?: number }) {
  return (
    <div className="space-y-3 border-t border-line pt-5 first:border-t-0 first:pt-0">
      <SkeletonBlock className="h-5 w-40" />
      <SkeletonRows count={rows} />
    </div>
  );
}

/** Left list plus right editor, for Rosters. */
export function SkeletonTwoPane() {
  return (
    <div className="grid gap-6 md:grid-cols-[260px_1fr]">
      <SkeletonRows count={8} />
      <div className="space-y-3">
        <SkeletonBlock className="h-12 w-full" />
        <SkeletonRows count={6} />
      </div>
    </div>
  );
}
