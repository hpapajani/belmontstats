"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { btn } from "@/components/admin/page-template";

/**
 * "Run now" button for one source. `route` is the last part of /api/admin/sync/<route>.
 * When `disabledReason` is set the button is disabled and the reason is shown beside it
 * (a sentence, not a tooltip, so it also works on a phone).
 */
export function SyncTriggerButton({ route, label, disabledReason }: { route: string; label: string; disabledReason?: string | null }) {
  const router = useRouter();
  const [state, setState] = useState<"idle" | "loading" | "success" | "error">("idle");
  const [message, setMessage] = useState<string | null>(null);

  async function handleClick() {
    setState("loading");
    setMessage(null);
    try {
      const res = await fetch(`/api/admin/sync/${route}`, { method: "POST" });
      const body = await res.json();
      if (!res.ok) throw new Error(body.message ?? "Something went wrong");
      setState("success");
      if (body.stoppedEarly) setMessage(`Stopped early after adding ${body.resultsUpdated} games. Run again to finish.`);
      else if (body.teamsProcessed !== undefined) setMessage(`Checked ${body.teamsProcessed} teams, ${body.resultsUpdated} games updated.`);
      else setMessage(`Done. ${body.resultsUpdated} updated.`);
      router.refresh(); // re-reads the table so "Last run" and "Result" show this run
    } catch (err) {
      setState("error");
      setMessage(err instanceof Error ? err.message : "Something went wrong");
    }
  }

  return (
    <div className="flex flex-col items-start gap-1">
      <button
        type="button"
        onClick={handleClick}
        disabled={state === "loading" || Boolean(disabledReason)}
        aria-busy={state === "loading"}
        className={`${btn.base} ${btn.secondary}`}
      >
        {state === "loading" ? "Running…" : label}
      </button>
      {/* We cannot promise the run survives leaving the page, so we do not say it can. */}
      {state === "loading" && <p className="t-label">Running. Keep this page open until it finishes.</p>}
      {disabledReason && <p className="t-label max-w-xs">{disabledReason}</p>}
      {message && (
        <p role={state === "error" ? "alert" : "status"} className={`t-label ${state === "error" ? "text-danger" : "text-fg"}`}>
          {state === "error" ? "Problem: " : ""}
          {message}
        </p>
      )}
    </div>
  );
}
