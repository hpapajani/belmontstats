export default function TeamsLoading() {
  return (
    <main
      role="status"
      aria-busy="true"
      aria-label="Loading teams"
      className="space-y-6 animate-pulse"
    >
      <div className="space-y-2">
        <div className="h-8 w-48 rounded-xl bg-raise" />
        <div className="h-4 w-80 rounded-lg bg-raise" />
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {Array.from({ length: 8 }).map((_, idx) => (
          <section
            key={idx}
            className="rounded-panel bg-panel p-5"
          >
            <div className="h-4 w-32 rounded bg-raise" />
            <div className="mt-3 space-y-2">
              <div className="h-12 w-full rounded-xl bg-raise" />
              <div className="h-12 w-full rounded-xl bg-raise" />
            </div>
          </section>
        ))}
      </div>
    </main>
  );
}
