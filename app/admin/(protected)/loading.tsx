export default function AdminLoading() {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label="Loading admin panel"
      className="space-y-6 animate-pulse"
    >
      <div className="h-8 w-52 rounded-xl bg-gray-200 dark:bg-slate-800" />
      <div className="rounded-2xl border border-gray-100 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="space-y-3">
          {Array.from({ length: 6 }).map((_, idx) => (
            <div
              key={idx}
              className="h-12 w-full rounded-xl bg-gray-100 dark:bg-slate-800/75"
            />
          ))}
        </div>
      </div>
    </div>
  );
}
