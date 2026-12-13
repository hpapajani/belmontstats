export default function BoxScoreLoading() {
  return (
    <main
      role="status"
      aria-busy="true"
      aria-label="Loading box score"
      className="space-y-6 animate-pulse"
    >
      {/* Scoreboard Header Skeleton */}
      <section className="rounded-panel bg-panel p-6">
        <div className="h-4 w-32 rounded bg-raise" />
        <div className="mt-4 flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div className="space-y-2">
            <div className="h-8 w-64 rounded-xl bg-raise" />
            <div className="h-4 w-40 rounded bg-raise" />
          </div>
          <div className="h-14 w-32 rounded-panel bg-raise" />
        </div>
      </section>

      {/* Player Stats Table Skeleton */}
      <section className="rounded-panel bg-panel p-6">
        <div className="h-6 w-48 rounded-lg bg-raise" />
        <div className="mt-4 space-y-2.5">
          {Array.from({ length: 8 }).map((_, idx) => (
            <div
              key={idx}
              className="h-11 w-full rounded-lg bg-raise"
            />
          ))}
        </div>
      </section>
    </main>
  );
}
