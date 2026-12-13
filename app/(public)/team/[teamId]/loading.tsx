export default function TeamDetailLoading() {
  return (
    <main
      role="status"
      aria-busy="true"
      aria-label="Loading team page"
      className="space-y-8 animate-pulse"
    >
      {/* Team Hero Header Skeleton */}
      <section className="min-h-[360px] rounded-panel bg-navy/80 p-8 md:min-h-[400px] flex flex-col justify-end">
        <div className="space-y-3">
          <div className="h-6 w-28 rounded-full bg-panel/20" />
          <div className="h-10 w-64 rounded-xl bg-panel/25" />
          <div className="h-5 w-40 rounded-lg bg-panel/15" />
        </div>
      </section>

      {/* Schedule & Roster Grid Skeleton */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <div className="rounded-panel bg-panel p-6">
            <div className="h-6 w-44 rounded-lg bg-raise" />
            <div className="mt-4 space-y-3">
              {Array.from({ length: 6 }).map((_, idx) => (
                <div
                  key={idx}
                  className="h-16 w-full rounded-xl bg-raise"
                />
              ))}
            </div>
          </div>
        </div>
        <div className="space-y-4">
          <div className="rounded-panel bg-panel p-6">
            <div className="h-6 w-36 rounded-lg bg-raise" />
            <div className="mt-4 space-y-2.5">
              {Array.from({ length: 8 }).map((_, idx) => (
                <div
                  key={idx}
                  className="h-10 w-full rounded-lg bg-raise"
                />
              ))}
            </div>
          </div>
        </div>
      </div>
    </main>
  );
}
