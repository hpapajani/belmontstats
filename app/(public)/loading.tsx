export default function PublicLoading() {
  return (
    <main
      role="status"
      aria-busy="true"
      aria-label="Loading page content"
      className="grid animate-pulse gap-3.5"
    >
      {/* Hero skeleton */}
      <section className="min-h-[260px] rounded-panel bg-raise" />

      {/* Results skeleton */}
      <section className="rounded-panel bg-panel p-4">
        <div className="h-5 w-40 rounded-chip bg-raise" />
        <div className="mt-3 flex gap-2.5 overflow-hidden">
          {Array.from({ length: 4 }).map((_, idx) => (
            <div
              key={idx}
              className="h-28 w-[212px] shrink-0 rounded-[14px] bg-raise"
            />
          ))}
        </div>
      </section>

      {/* Teams skeleton */}
      <section className="rounded-panel bg-panel p-4">
        <div className="h-5 w-36 rounded-chip bg-raise" />
        <div className="mt-3 flex flex-wrap gap-2">
          {Array.from({ length: 8 }).map((_, idx) => (
            <div key={idx} className="h-11 w-36 rounded-ctl bg-raise" />
          ))}
        </div>
      </section>
    </main>
  );
}
