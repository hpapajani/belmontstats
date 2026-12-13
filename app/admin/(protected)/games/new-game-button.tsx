"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Plus, Copy, Check } from "lucide-react";
import { toast } from "sonner";

export interface TeamOption {
  teamId: string;
  label: string;
}

/**
 * FR-008/FR-009 (003-v3-roadmap/admin-panel-ux): manual game creation
 * for scrimmages/non-synced opponents. Same native-`<dialog>` pattern as
 * `GameEditPanel`.
 */
export function NewGameButton({ teams }: { teams: TeamOption[] }) {
  const router = useRouter();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [teamId, setTeamId] = useState(teams[0]?.teamId ?? "");
  const [opponent, setOpponent] = useState("");
  const [date, setDate] = useState("");
  const [homeAway, setHomeAway] = useState<"home" | "away">("home");
  const [newPin, setNewPin] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleCopyPin(pinToCopy: string) {
    try {
      await navigator.clipboard.writeText(pinToCopy);
      setCopied(true);
      toast.success("PIN copied to clipboard");
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error("Could not copy PIN to clipboard");
    }
  }

  function openDialog() {
    setOpponent("");
    setDate("");
    setHomeAway("home");
    setNewPin(null);
    setError(null);
    dialogRef.current?.showModal();
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const response = await fetch("/api/admin/games", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ teamId, opponent, date, homeAway }),
      });
      const body = await response.json();
      if (!response.ok) {
        throw new Error(body.message ?? "Something went wrong");
      }
      setNewPin(body.pin);
      toast.success("Game created", {
        description: `vs ${opponent.trim()} (${date})`,
      });
      router.refresh();
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Something went wrong";
      setError(msg);
      toast.error("Failed to create game", { description: msg });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={openDialog}
        className="font-display flex min-h-11 items-center gap-1.5 rounded-lg bg-maroon px-6 text-xs font-semibold tracking-widest text-white uppercase shadow-md transition hover:bg-maroon-light"
      >
        <Plus size={14} />
        New Game
      </button>
      <dialog
        ref={dialogRef}
        onClose={() => setError(null)}
        className="m-auto w-full max-w-md rounded-2xl border border-gray-100 p-6 shadow-xl backdrop:bg-black/40"
      >
        <h2 className="font-display text-lg font-semibold tracking-wide text-navy uppercase">
          New Game
        </h2>
        {newPin ? (
          <div className="mt-4 space-y-4">
            <p className="text-sm text-gray-600">Game created.</p>
            <div className="flex items-center gap-2">
              <p className="font-mono text-lg font-bold text-maroon">
                Access code: {newPin}
              </p>
              <button
                type="button"
                onClick={() => handleCopyPin(newPin)}
                aria-label="Copy PIN to clipboard"
                className="inline-flex h-8 items-center gap-1 rounded-md border border-gray-200 bg-gray-50 px-2.5 text-xs font-semibold text-navy transition hover:bg-gray-100"
              >
                {copied ? <Check size={13} /> : <Copy size={13} />}
                {copied ? "Copied" : "Copy"}
              </button>
            </div>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => dialogRef.current?.close()}
                className="font-display min-h-11 rounded-lg bg-navy px-6 text-xs font-semibold tracking-widest text-white uppercase hover:bg-navy-light"
              >
                Done
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="mt-4 space-y-4">
            <label className="flex flex-col gap-1 text-xs font-semibold text-gray-600">
              Team
              <select
                value={teamId}
                onChange={(e) => setTeamId(e.target.value)}
                required
                className="min-h-11 rounded-lg border border-gray-200 bg-gray-50 px-3 text-base outline-none focus:border-maroon"
              >
                {teams.map((t) => (
                  <option key={t.teamId} value={t.teamId}>
                    {t.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1 text-xs font-semibold text-gray-600">
              Opponent
              <input
                value={opponent}
                onChange={(e) => setOpponent(e.target.value)}
                required
                className="min-h-11 rounded-lg border border-gray-200 bg-gray-50 px-3 text-base outline-none focus:border-maroon"
              />
            </label>
            <label className="flex flex-col gap-1 text-xs font-semibold text-gray-600">
              Date
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                required
                className="min-h-11 rounded-lg border border-gray-200 bg-gray-50 px-3 text-base outline-none focus:border-maroon"
              />
            </label>
            <label className="flex flex-col gap-1 text-xs font-semibold text-gray-600">
              Home / Away
              <select
                value={homeAway}
                onChange={(e) => setHomeAway(e.target.value as "home" | "away")}
                className="min-h-11 rounded-lg border border-gray-200 bg-gray-50 px-3 text-base outline-none focus:border-maroon"
              >
                <option value="home">Home</option>
                <option value="away">Away</option>
              </select>
            </label>
            {error && (
              <p role="alert" className="text-sm text-red-600">
                {error}
              </p>
            )}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => dialogRef.current?.close()}
                className="font-display min-h-11 rounded-lg border border-gray-200 px-4 text-xs font-semibold tracking-widest text-gray-600 uppercase hover:bg-gray-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting || teams.length === 0}
                className="font-display min-h-11 rounded-lg bg-maroon px-6 text-xs font-semibold tracking-widest text-white uppercase shadow-md transition hover:bg-maroon-light disabled:opacity-50"
              >
                {submitting ? "Creating..." : "Create"}
              </button>
            </div>
          </form>
        )}
      </dialog>
    </>
  );
}
