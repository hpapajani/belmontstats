"use client";

import { useEffect } from "react";
import Link from "next/link";
import { isDatabaseConnectionError } from "@/lib/errors";

export default function EntryError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("Game-day stat entry error:", error);
  }, [error]);

  const isConn = isDatabaseConnectionError(error);

  return (
    <div className="flex min-h-[50vh] items-center justify-center p-6">
      <main className="w-full max-w-md rounded-2xl border border-gray-100 bg-white p-8 text-center shadow-sm dark:border-border dark:bg-surface-card">
        <h1 className="athletic-title text-xl font-bold text-navy dark:text-white">
          {isConn ? "Connection Notice" : "Stat Entry Notice"}
        </h1>
        <p className="mt-3 text-sm text-gray-600 dark:text-gray-300">
          {isConn
            ? "We're having trouble connecting to the stat recording system right now. Your entries are safe. Please wait a moment and try again."
            : "We encountered an issue loading this game entry sheet. Please try again."}
        </p>
        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={reset}
            className="font-display rounded-lg bg-navy px-6 py-2.5 text-xs font-semibold tracking-widest text-white uppercase shadow-md transition hover:bg-navy-light dark:bg-maroon dark:hover:bg-maroon-light"
          >
            Try again
          </button>
          <Link
            href="/"
            className="font-display rounded-lg border border-gray-200 bg-gray-50 px-5 py-2.5 text-xs font-semibold tracking-widest text-gray-700 uppercase transition hover:bg-gray-100 dark:border-border dark:bg-surface-elevated dark:text-gray-200 dark:hover:bg-surface-muted"
          >
            Return Home
          </Link>
        </div>
      </main>
    </div>
  );
}
