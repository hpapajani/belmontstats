"use client";

/**
 * T046: any uncaught error rendering a public page (most commonly a
 * transient DB connection issue, SC-007) shows this instead of a raw
 * server-error page. Applies to every route under (public). Next.js
 * error boundaries wrap their whole route-group subtree.
 */
export default function PublicError({
  reset,
}: {
  error: Error;
  reset: () => void;
}) {
  return (
    <main className="rounded-panel bg-panel p-6 text-center">
      <p className="text-muted">
        We&apos;re having trouble loading this right now. Please try again
        shortly.
      </p>
      <button
        type="button"
        onClick={reset}
        className="mt-4 min-h-11 rounded-ctl bg-team px-6 font-semibold text-white transition-opacity hover:opacity-90 active:scale-[0.97]"
      >
        Try again
      </button>
    </main>
  );
}
