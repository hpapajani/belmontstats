export default function AthleteLoading() {
  return (
    <main
      role="status"
      aria-busy="true"
      aria-label="Loading athlete profile"
      className="space-y-6 animate-pulse"
    >
      <section className="rounded-panel bg-panel p-6">
        <div className="h-8 w-56 rounded-xl bg-raise" />
        <div className="mt-2 h-4 w-36 rounded bg-raise" />
      </section>

      <section className="rounded-panel bg-panel p-6">
        <div className="h-6 w-44 rounded-lg bg-raise" />
        <div className="mt-4 space-y-3">
          {Array.from({ length: 5 }).map((_, idx) => (
            <div
              key={idx}
              className="h-14 w-full rounded-xl bg-raise"
            />
          ))}
        </div>
      </section>
    </main>
  );
}
