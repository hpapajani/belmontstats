"use client";

import { useEffect } from "react";
import Link from "next/link";
import { isDatabaseConnectionError } from "@/lib/errors";

export default function RootError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("Uncaught application error:", error);
  }, [error]);

  const isConn = isDatabaseConnectionError(error);

  return (
    <div className="flex min-h-[50vh] items-center justify-center p-6">
      <main className="w-full max-w-md rounded-panel bg-panel p-8 text-center">
        <h1 className="text-xl font-bold">
          {isConn ? "Connection notice" : "Something went wrong"}
        </h1>
        <p className="mt-3 text-sm text-muted">
          {isConn
            ? "We're having trouble connecting to the database right now. Please try again in a few moments."
            : "We encountered an unexpected issue while loading this page."}
        </p>
        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={reset}
            className="min-h-11 rounded-ctl bg-team px-6 font-semibold text-white transition-opacity hover:opacity-90"
          >
            Try again
          </button>
          <Link
            href="/"
            className="inline-flex min-h-11 items-center rounded-ctl bg-raise px-5 font-semibold transition-colors hover:bg-track"
          >
            Return Home
          </Link>
        </div>
      </main>
    </div>
  );
}
