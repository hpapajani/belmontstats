export default function AboutLoading() {
  return (
    <main
      role="status"
      aria-busy="true"
      aria-label="Loading about page"
      className="space-y-6 animate-pulse"
    >
      <section className="rounded-panel bg-panel p-8">
        <div className="h-9 w-64 rounded-xl bg-raise" />
        <div className="mt-4 space-y-2.5">
          <div className="h-4 w-full rounded bg-raise" />
          <div className="h-4 w-5/6 rounded bg-raise" />
          <div className="h-4 w-3/4 rounded bg-raise" />
        </div>
      </section>
    </main>
  );
}
