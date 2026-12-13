"use client";

import { useEffect } from "react";
import Link from "next/link";
import { isDatabaseConnectionError } from "@/lib/errors";

export default function AdminError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("Admin portal error:", error);
  }, [error]);

  const isConn = isDatabaseConnectionError(error);

  return (
    <div className="flex min-h-[40vh] items-center justify-center p-6">
      <main className="w-full max-w-lg rounded-2xl border border-gray-100 bg-white p-8 text-center shadow-sm dark:border-border dark:bg-surface-card">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-amber-50 text-amber-600 dark:bg-amber-950/40 dark:text-amber-400 font-bold text-lg">
          !
        </div>
        <h1 className="athletic-title mt-4 text-xl font-bold text-navy dark:text-white">
          {isConn ? "Database Connection Issue" : "Admin Panel Notice"}
        </h1>
        <p className="mt-2 text-sm text-gray-600 dark:text-gray-300">
          {isConn
            ? "We're having trouble connecting to the database right now. Please wait a moment and try again."
            : "The admin dashboard encountered an unexpected error while processing this request."}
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
            href="/admin/games"
            className="font-display rounded-lg border border-gray-200 bg-gray-50 px-5 py-2.5 text-xs font-semibold tracking-widest text-gray-700 uppercase transition hover:bg-gray-100 dark:border-border dark:bg-surface-elevated dark:text-gray-200 dark:hover:bg-surface-muted"
          >
            Admin Games
          </Link>
        </div>
      </main>
    </div>
  );
}
