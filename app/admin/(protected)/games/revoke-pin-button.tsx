"use client";

import { useState } from "react";
import { Copy, Check } from "lucide-react";
import { toast } from "sonner";

/**
 * FR-006 (003-v3-roadmap/admin-panel-ux): relabeled "Regenerate" — the
 * safe, primary PIN action (always issues a valid new PIN, never leaves
 * the game inaccessible). Calls the same `revokeAndReissuePin()` endpoint
 * unchanged; only the UI label/styling changed to read as primary next
 * to the new, genuinely dangerous `RevokeOnlyButton`.
 */
export function RevokePinButton({ gameId }: { gameId: string }) {
  const [newPin, setNewPin] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function handleCopy(pinToCopy: string) {
    try {
      await navigator.clipboard.writeText(pinToCopy);
      setCopied(true);
      toast.success("PIN copied to clipboard");
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error("Could not copy PIN to clipboard");
    }
  }

  async function handleClick() {
    setError(null);
    setPending(true);
    try {
      const response = await fetch(`/api/admin/games/${gameId}/revoke-pin`, {
        method: "POST",
      });
      const body = await response.json();
      if (!response.ok) {
        throw new Error(body.message ?? "Something went wrong");
      }
      setNewPin(body.newPin);
      toast.success("New PIN generated", {
        description: `Access code: ${body.newPin}`,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Something went wrong";
      setError(msg);
      toast.error("Failed to regenerate PIN", { description: msg });
    } finally {
      setPending(false);
    }
  }

  if (newPin) {
    return (
      <div className="flex items-center gap-2">
        <p className="font-mono text-sm font-bold text-maroon dark:text-amber">
          New access code: {newPin}
        </p>
        <button
          type="button"
          onClick={() => handleCopy(newPin)}
          aria-label="Copy PIN to clipboard"
          className="inline-flex h-8 items-center gap-1 rounded-md border border-gray-200 bg-gray-50 px-2.5 text-xs font-semibold text-navy transition hover:bg-gray-100 dark:border-border dark:bg-surface-elevated dark:text-white"
        >
          {copied ? <Check size={13} /> : <Copy size={13} />}
          {copied ? "Copied" : "Copy"}
        </button>
      </div>
    );
  }

  return (
    <div className="flex items-center gap-3">
      <button
        type="button"
        onClick={handleClick}
        disabled={pending}
        className="font-display min-h-9 rounded-lg bg-navy px-4 text-xs font-semibold tracking-widest text-white uppercase shadow-md transition hover:bg-navy-light disabled:opacity-50"
      >
        {pending ? "Regenerating..." : "Regenerate"}
      </button>
      {error && (
        <p role="alert" className="text-sm text-red-600">
          {error}
        </p>
      )}
    </div>
  );
}
