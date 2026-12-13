"use client";

import { useMemo, useState } from "react";
import { btn, field } from "@/components/admin/page-template";
import { parseBulkLine } from "@/lib/roster/bulk-parse";

interface BulkResult {
  line: string;
  status: "added" | "failed";
  reason?: string;
}

/**
 * Bulk paste: one "Name, Grad. year, Number" line per athlete.
 * As you type, a preview table shows how each line will be read and flags bad lines BEFORE you
 * import (it uses the same parseBulkLine function as the server, so the preview cannot lie).
 * After importing, lines that failed stay in the box with the reason, so you fix them and import again.
 */
export function BulkRosterForm({ teamId, onImported }: { teamId: string; onImported: () => void | Promise<void> }) {
  const [paste, setPaste] = useState("");
  const [summary, setSummary] = useState<string | null>(null);
  const [failures, setFailures] = useState<BulkResult[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Re-parse whenever the text changes (like re-running a Python list comprehension).
  const preview = useMemo(
    () =>
      paste
        .split("\n")
        .map((l) => l.trim())
        .filter(Boolean)
        .map((line) => ({ line, parsed: parseBulkLine(line) })),
    [paste],
  );
  const badCount = preview.filter((p) => !p.parsed.ok).length;
  const goodCount = preview.length - badCount;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSummary(null);
    setSubmitting(true);
    try {
      const res = await fetch("/api/admin/rosters/bulk", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ teamId, paste }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.message ?? "Something went wrong");
      const results = body.results as BulkResult[];
      const failed = results.filter((r) => r.status === "failed");
      const added = results.length - failed.length;
      setSummary(failed.length === 0 ? `${added} added.` : `${added} added. ${failed.length} need fixing.`);
      setFailures(failed);
      // Keep only the failed lines in the box so they can be fixed and re-imported.
      setPaste(failed.map((f) => f.line).join("\n"));
      await onImported();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-3">
      <label className="t-label flex flex-col gap-1">
        One athlete per line: Name, Grad. year, Number (number is optional)
        <textarea
          value={paste}
          onChange={(e) => {
            setPaste(e.target.value);
            setFailures([]);
          }}
          rows={6}
          placeholder={"Sarah Chen,2027,7\nJordan Lee,2028"}
          className={`${field} font-mono`}
        />
      </label>

      {preview.length > 0 && (
        <div className="table-scroll relative overflow-x-auto">
          <table className="t-body w-full">
            <thead>
              <tr className="text-left">
                <th className="t-th py-1 pr-3">Name</th>
                <th className="t-th py-1 pr-3">Grad. year</th>
                <th className="t-th py-1 pr-3">Number</th>
                <th className="t-th py-1">Check</th>
              </tr>
            </thead>
            <tbody>
              {preview.map((p, i) => {
                const reason = !p.parsed.ok ? p.parsed.reason : failures.find((f) => f.line === p.line)?.reason;
                return (
                  <tr key={i} className="border-t border-line">
                    {p.parsed.ok ? (
                      <>
                        <td className="py-1 pr-3">{p.parsed.firstName} {p.parsed.lastName}</td>
                        <td className="py-1 pr-3 tabular-nums">{p.parsed.classYear}</td>
                        <td className="py-1 pr-3 tabular-nums">{p.parsed.jerseyNumber ?? "—"}</td>
                      </>
                    ) : (
                      <td colSpan={3} className="py-1 pr-3 font-mono">{p.line}</td>
                    )}
                    <td className={`py-1 ${reason ? "text-danger" : "text-muted"}`}>{reason ?? "OK"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={submitting || goodCount === 0} className={`${btn.base} ${btn.primary}`}>
          {submitting ? "Importing…" : goodCount === 0 ? "Import" : `Import ${goodCount} ${goodCount === 1 ? "athlete" : "athletes"}`}
        </button>
        {badCount > 0 && <span className="t-body text-danger">{badCount} {badCount === 1 ? "line needs" : "lines need"} fixing. They will be skipped.</span>}
        {summary && <span role="status" className="t-body font-semibold">{summary}</span>}
      </div>
      {error && (
        <p role="alert" className="t-body text-danger">
          {error}
        </p>
      )}
    </form>
  );
}
