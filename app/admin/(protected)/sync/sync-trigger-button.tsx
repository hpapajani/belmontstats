"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { SyncSource } from "@/lib/scraper/types";

const PRIMARY_BUTTON =
  "font-display min-h-11 rounded-lg bg-navy px-6 text-xs font-semibold tracking-widest text-white uppercase shadow-md transition hover:bg-navy-light disabled:opacity-50";

/**
 * Manual "sync now" trigger (T064, FR-030 AMENDED) — always a
 * single-source button, never a combined "sync all." `source` accepts
 * "maxpreps" too, even though it isn't a `SyncSource` (no lock/
 * sync_status row) — the admin route handles it as a separate case.
 */
export function SyncTriggerButton({
  source,
  label,
}: {
  source: SyncSource | "maxpreps";
  label: string;
}) {
  const router = useRouter();
  const [state, setState] = useState<"idle" | "loading" | "success" | "error">(
    "idle",
  );
  const [message, setMessage] = useState<string | null>(null);

  async function handleClick() {
    setState("loading");
    setMessage(null);
    try {
      const response = await fetch(`/api/admin/sync/${source}`, {
        method: "POST",
      });
      const body = await response.json();
      if (!response.ok) {
        throw new Error(body.message ?? "Something went wrong");
      }
      setState("success");
      // The MaxPreps route also reports how many teams it scanned; Athletic.net doesn't.
      setMessage(
        body.teamsProcessed !== undefined
          ? `Synced ${body.teamsProcessed} team(s): ${body.resultsUpdated} game(s) updated.`
          : `Synced: ${body.resultsUpdated} result(s) updated.`,
      );
      // "Last successful sync" (and the stale-sync warning banner) are
      // rendered server-side from sync_status — without this they'd keep
      // showing the pre-sync date until the admin manually reloads,
      // making a successful sync look like it did nothing.
      router.refresh();
    } catch (err) {
      setState("error");
      setMessage(err instanceof Error ? err.message : "Something went wrong");
    }
  }

  return (
    <div className="flex flex-col gap-2">
      <button
        type="button"
        onClick={handleClick}
        disabled={state === "loading"}
        aria-busy={state === "loading"}
        className={`${PRIMARY_BUTTON} inline-flex items-center gap-2`}
      >
        {state === "loading" && (
          <span
            aria-hidden="true"
            className="h-3 w-3 animate-spin rounded-full border-2 border-white/40 border-t-white"
          />
        )}
        {state === "loading" ? "Syncing..." : `Sync ${label} now`}
      </button>
      {message && (
        <p
          role={state === "error" ? "alert" : "status"}
          className={`rounded-lg border px-3 py-2 text-sm font-medium ${
            state === "error"
              ? "border-red-200 bg-red-50 text-red-700"
              : "border-green-200 bg-green-50 text-green-700"
          }`}
        >
          {state === "error" ? "⚠ " : "✓ "}
          {message}
        </p>
      )}
    </div>
  );
}
