"use client";

import { useEffect } from "react";
import Link from "next/link";
import { isDatabaseConnectionError } from "@/lib/errors";
import { Banner } from "@/components/admin/banner";
import { btn } from "@/components/admin/page-template";

/**
 * Error screen for every protected admin page. Because this file lives INSIDE the
 * `(protected)` folder, Next.js renders it inside the protected layout: the header and
 * nav stay on screen, so you can click to another page instead of being stranded.
 * (Python analogy: a try/except around only the page body, not the whole app.)
 *
 * `error.digest` is a short code Next.js attaches to server errors; it matches a line
 * in the server logs, so quoting it makes a problem easy to find.
 */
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
  const reference = error.digest ?? "none";

  return (
    <div className="mx-auto max-w-xl space-y-4">
      <h1 className="t-page-title">{isConn ? "Database Connection Issue" : "Something went wrong"}</h1>
      <Banner variant="danger" title={isConn ? "We can't reach the database right now." : "This page could not load."}>
        {isConn
          ? "Please wait a moment and try again."
          : "Try again. If it keeps happening, send the reference code below to whoever maintains the site."}
      </Banner>
      <p className="t-label">
        Reference code: <span className="tabular-nums text-fg">{reference}</span>
      </p>
      <div className="flex flex-wrap gap-3">
        <button type="button" onClick={reset} className={`${btn.base} ${btn.primary}`}>
          Retry
        </button>
        <Link href="/admin/games" className={`${btn.base} ${btn.secondary}`}>
          Admin Games
        </Link>
      </div>
    </div>
  );
}
