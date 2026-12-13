"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Pencil } from "lucide-react";
import { canEnterStats, type GameStatus } from "@/lib/game/effective-status";
import type { SportName } from "@/config/school.config";

/**
 * A small edit icon shown wherever a game appears (home, team schedule,
 * box score) — pops up a PIN-entry dialog rather than requiring the crew
 * to already know the /entry/[gameId] URL. On a valid PIN it hands off to
 * the full entry page (lib/auth/pin.ts's real check runs there too).
 *
 * Renders nothing for a `no_data_available`/`final_score_only` game
 * (T015, FR-006/FR-018), or for any status but `stats_synced` on the 4
 * auto-synced sports (T068, FR-031/FR-047) — no from-scratch PIN-entry
 * flow exists for those sports at all, only the post-sync correction path.
 */
export function EditGameButton({
  gameId,
  status,
  sport,
}: {
  gameId: string;
  status: GameStatus;
  sport: SportName;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const router = useRouter();
  const [pin, setPin] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);

  if (!canEnterStats(status, sport)) {
    return null;
  }

  async function openDialog() {
    setPin("");
    setError(null);
    // Admin override: a signed-in admin goes straight to the entry screen, no code needed.
    try {
      const res = await fetch("/api/admin/session-status");
      const body = (await res.json()) as { isAdmin?: boolean };
      if (body.isAdmin) {
        router.push(`/entry/${gameId}`);
        return;
      }
    } catch {
      // Offline or failed check: fall back to the normal code dialog.
    }
    dialogRef.current?.showModal();
  }

  function closeDialog() {
    dialogRef.current?.close();
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setChecking(true);
    try {
      const response = await fetch(`/api/entry/${gameId}/verify-pin`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pin }),
      });
      const body = await response.json();
      if (!response.ok) {
        throw new Error(body.message ?? "Something went wrong");
      }
      closeDialog();
      router.push(`/entry/${gameId}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong");
    } finally {
      setChecking(false);
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={openDialog}
        aria-label="Edit stats"
        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-ctl text-muted transition-colors duration-150 hover:text-fg active:scale-[0.97]"
      >
        <Pencil size={14} />
      </button>
      <dialog
        ref={dialogRef}
        onClose={() => setError(null)}
        className="m-auto w-full max-w-sm rounded-panel bg-panel p-6 text-fg backdrop:bg-black/40"
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <h2 className="text-lg font-bold">
            Enter stats
          </h2>
          <label
            htmlFor={`edit-pin-${gameId}`}
            className="flex flex-col gap-1 text-sm font-semibold text-muted"
          >
            Access code
            <input
              id={`edit-pin-${gameId}`}
              value={pin}
              onChange={(e) => setPin(e.target.value)}
              required
              autoFocus
              inputMode="numeric"
              className="min-h-12 rounded-ctl border-0 bg-raise px-4 tabular-nums text-lg tracking-widest outline-none focus:ring-2 focus:ring-link"
            />
          </label>
          {error && (
            <p role="alert" className="text-sm text-red-600">
              {error}
            </p>
          )}
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={closeDialog}
              className="min-h-11 rounded-ctl bg-raise px-4 font-semibold transition-colors hover:bg-track"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={checking}
              className="min-h-11 rounded-ctl bg-team px-6 font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-50"
            >
              {checking ? "Checking..." : "Continue"}
            </button>
          </div>
        </form>
      </dialog>
    </>
  );
}
