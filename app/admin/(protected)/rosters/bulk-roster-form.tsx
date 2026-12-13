"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

const PRIMARY_BUTTON =
  "font-display min-h-11 rounded-lg bg-maroon px-6 text-xs font-semibold tracking-widest text-white uppercase shadow-md transition hover:bg-maroon-light disabled:opacity-50";

interface BulkResult {
  line: string;
  status: "added" | "failed";
  reason?: string;
}

/** Bulk CSV/paste import (T032, FR-021 AMENDED): one `name,classYear` line per athlete, no header — grade is always computed from classYear, never a direct input. */
export function BulkRosterForm({ teamId }: { teamId: string }) {
  const router = useRouter();
  const [paste, setPaste] = useState("");
  const [results, setResults] = useState<BulkResult[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const response = await fetch("/api/admin/rosters/bulk", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ teamId, paste }),
      });
      const body = await response.json();
      if (!response.ok) {
        throw new Error(body.message ?? "Something went wrong");
      }
      setResults(body.results);
      setPaste("");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-3">
      <form onSubmit={handleSubmit} className="space-y-3">
        <label htmlFor="bulk-paste" className="flex flex-col gap-1 text-xs font-semibold text-gray-600">
          Paste roster (one per line: Name, Grad. year, Number; number is
          optional; grade is computed automatically)
          <textarea
            id="bulk-paste"
            value={paste}
            onChange={(e) => setPaste(e.target.value)}
            required
            rows={6}
            placeholder={"Sarah Chen,2027,7\nJordan Lee,2028"}
            className="rounded-lg border border-gray-200 bg-gray-50 p-3 font-mono text-sm outline-none focus:border-maroon"
          />
        </label>
        <button type="submit" disabled={submitting} className={PRIMARY_BUTTON}>
          {submitting ? "Importing..." : "Import"}
        </button>
        {error && (
          <p role="alert" className="text-sm text-red-600">
            {error}
          </p>
        )}
      </form>

      {results && (
        <ul className="divide-y divide-gray-100 rounded-xl border border-gray-100">
          {results.map((r, i) => (
            <li key={i} className="flex items-center justify-between gap-3 p-3 text-sm">
              <span className="font-mono text-gray-700">{r.line}</span>
              {r.status === "added" ? (
                <span className="font-display text-xs font-semibold tracking-wide text-green-700 uppercase">
                  Added
                </span>
              ) : (
                <span className="font-display text-xs font-semibold tracking-wide text-maroon uppercase">
                  Failed: {r.reason}
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
