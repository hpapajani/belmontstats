"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { CalendarPlus, Copy, Check } from "lucide-react";
import { toast } from "sonner";
import type { TeamOption } from "./types";

export function CreateEventDialog({ teams }: { teams: TeamOption[] }) {
  const router = useRouter();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [teamId, setTeamId] = useState(teams[0]?.teamId ?? "");
  const [eventName, setEventName] = useState("");
  const [opponent, setOpponent] = useState("");
  const [date, setDate] = useState("");
  const [startTime, setStartTime] = useState("");
  const [homeAway, setHomeAway] = useState<"home" | "away">("home");
  const [teamScore, setTeamScore] = useState("");
  const [opponentScore, setOpponentScore] = useState("");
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
    setTeamId(teams[0]?.teamId ?? "");
    setEventName("");
    setOpponent("");
    setDate("");
    setStartTime("");
    setHomeAway("home");
    setTeamScore("");
    setOpponentScore("");
    setNewPin(null);
    setError(null);
    dialogRef.current?.showModal();
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const trimmedEvent = eventName.trim();
      const trimmedOpponent = opponent.trim();
      if (!trimmedEvent && !trimmedOpponent) {
        throw new Error("Please enter an event name or opponent");
      }

      const parsedTeamScore =
        teamScore.trim() === "" ? null : Number(teamScore);
      const parsedOpponentScore =
        opponentScore.trim() === "" ? null : Number(opponentScore);

      if (
        parsedTeamScore !== null &&
        (isNaN(parsedTeamScore) || parsedTeamScore < 0)
      ) {
        throw new Error("Team score must be a valid non-negative number");
      }
      if (
        parsedOpponentScore !== null &&
        (isNaN(parsedOpponentScore) || parsedOpponentScore < 0)
      ) {
        throw new Error("Opponent score must be a valid non-negative number");
      }

      const response = await fetch("/api/admin/games", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          teamId,
          eventName: trimmedEvent || null,
          opponent: trimmedOpponent || trimmedEvent,
          date,
          startTime: startTime.trim() || null,
          homeAway,
          teamScore: parsedTeamScore,
          opponentScore: parsedOpponentScore,
        }),
      });

      const body = await response.json();
      if (!response.ok) {
        throw new Error(body.message ?? "Something went wrong");
      }
      setNewPin(body.pin);
      toast.success("Event created", {
        description: `${trimmedEvent || trimmedOpponent} (${date})`,
      });
      router.refresh();
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Something went wrong";
      setError(msg);
      toast.error("Failed to create event", { description: msg });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={openDialog}
        className="font-display flex min-h-11 items-center gap-1.5 rounded-lg border border-navy/20 bg-white px-5 text-xs font-semibold tracking-widest text-navy uppercase shadow-sm transition hover:border-navy hover:bg-navy hover:text-white dark:border-border dark:bg-surface-card dark:text-white dark:hover:bg-navy-light"
      >
        <CalendarPlus size={14} />
        Create Event
      </button>
      <dialog
        ref={dialogRef}
        onClose={() => setError(null)}
        className="m-auto w-full max-w-lg rounded-2xl border border-gray-100 bg-white p-6 shadow-xl backdrop:bg-black/40 dark:border-border dark:bg-surface-card dark:text-white"
      >
        <h2 className="font-display text-lg font-semibold tracking-wide text-navy uppercase dark:text-white">
          Schedule Event / Meet
        </h2>
        <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
          Schedule track & field meets, cross country invitationals, or
          tournaments.
        </p>

        {newPin ? (
          <div className="mt-4 space-y-4">
            <div className="rounded-xl border border-green-200 bg-green-50 p-4 dark:border-green-800 dark:bg-green-950/40">
              <p className="text-sm font-semibold text-green-900 dark:text-green-300">
                Event successfully created!
              </p>
              <p className="mt-2 text-xs text-green-700 dark:text-green-400">
                Provide this access code to the stats crew recording results:
              </p>
              <div className="mt-1 flex items-center gap-2">
                <p className="font-mono text-2xl font-bold text-navy dark:text-white">
                  {newPin}
                </p>
                <button
                  type="button"
                  onClick={() => handleCopyPin(newPin)}
                  aria-label="Copy PIN to clipboard"
                  className="inline-flex h-8 items-center gap-1 rounded-md border border-green-300 bg-white px-2.5 text-xs font-semibold text-navy transition hover:bg-green-100 dark:border-green-700 dark:bg-surface-elevated dark:text-white"
                >
                  {copied ? <Check size={13} /> : <Copy size={13} />}
                  {copied ? "Copied" : "Copy"}
                </button>
              </div>
            </div>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => dialogRef.current?.close()}
                className="font-display min-h-11 rounded-lg bg-navy px-6 text-xs font-semibold tracking-widest text-white uppercase hover:bg-navy-light dark:bg-maroon dark:hover:bg-maroon-light"
              >
                Done
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="mt-4 space-y-4">
            <label className="flex flex-col gap-1 text-xs font-semibold text-gray-600 dark:text-gray-300">
              Team
              <select
                value={teamId}
                onChange={(e) => setTeamId(e.target.value)}
                required
                className="min-h-11 rounded-lg border border-gray-200 bg-gray-50 px-3 text-base outline-none focus:border-maroon dark:border-border dark:bg-surface-elevated dark:text-white"
              >
                {teams.map((t) => (
                  <option key={t.teamId} value={t.teamId}>
                    {t.label}
                  </option>
                ))}
              </select>
            </label>

            <label className="flex flex-col gap-1 text-xs font-semibold text-gray-600 dark:text-gray-300">
              Event Name
              <input
                value={eventName}
                onChange={(e) => setEventName(e.target.value)}
                required
                placeholder="e.g. Middlesex League Championship"
                className="min-h-11 rounded-lg border border-gray-200 bg-gray-50 px-3 text-base outline-none focus:border-maroon dark:border-border dark:bg-surface-elevated dark:text-white"
              />
            </label>

            <label className="flex flex-col gap-1 text-xs font-semibold text-gray-600 dark:text-gray-300">
              Opponent / Host Venue (Optional)
              <input
                value={opponent}
                onChange={(e) => setOpponent(e.target.value)}
                placeholder="e.g. Multiple Teams / Reggie Lewis Center"
                className="min-h-11 rounded-lg border border-gray-200 bg-gray-50 px-3 text-base outline-none focus:border-maroon dark:border-border dark:bg-surface-elevated dark:text-white"
              />
            </label>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <label className="flex flex-col gap-1 text-xs font-semibold text-gray-600 dark:text-gray-300">
                Date
                <input
                  type="date"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  required
                  className="min-h-11 rounded-lg border border-gray-200 bg-gray-50 px-3 text-base outline-none focus:border-maroon dark:border-border dark:bg-surface-elevated dark:text-white"
                />
              </label>

              <label className="flex flex-col gap-1 text-xs font-semibold text-gray-600 dark:text-gray-300">
                Start Time (Optional)
                <input
                  type="text"
                  value={startTime}
                  onChange={(e) => setStartTime(e.target.value)}
                  placeholder="e.g. 9:30 AM"
                  className="min-h-11 rounded-lg border border-gray-200 bg-gray-50 px-3 text-base outline-none focus:border-maroon dark:border-border dark:bg-surface-elevated dark:text-white"
                />
              </label>
            </div>

            <label className="flex flex-col gap-1 text-xs font-semibold text-gray-600 dark:text-gray-300">
              Location
              <select
                value={homeAway}
                onChange={(e) => setHomeAway(e.target.value as "home" | "away")}
                className="min-h-11 rounded-lg border border-gray-200 bg-gray-50 px-3 text-base outline-none focus:border-maroon dark:border-border dark:bg-surface-elevated dark:text-white"
              >
                <option value="home">Home / Local</option>
                <option value="away">Away / Neutral</option>
              </select>
            </label>

            <div className="border-t border-gray-100 pt-3 dark:border-border">
              <span className="font-display block text-xs font-semibold tracking-wider text-navy uppercase dark:text-white">
                Scores (Optional, for completed dual meets)
              </span>
              <div className="mt-2 grid grid-cols-1 gap-4 sm:grid-cols-2">
                <label className="flex flex-col gap-1 text-xs font-semibold text-gray-600 dark:text-gray-300">
                  Team Score
                  <input
                    type="number"
                    min="0"
                    step="1"
                    value={teamScore}
                    onChange={(e) => setTeamScore(e.target.value)}
                    placeholder="e.g. 72"
                    className="min-h-11 rounded-lg border border-gray-200 bg-gray-50 px-3 text-base outline-none focus:border-maroon dark:border-border dark:bg-surface-elevated dark:text-white"
                  />
                </label>
                <label className="flex flex-col gap-1 text-xs font-semibold text-gray-600 dark:text-gray-300">
                  Opponent Score
                  <input
                    type="number"
                    min="0"
                    step="1"
                    value={opponentScore}
                    onChange={(e) => setOpponentScore(e.target.value)}
                    placeholder="e.g. 64"
                    className="min-h-11 rounded-lg border border-gray-200 bg-gray-50 px-3 text-base outline-none focus:border-maroon dark:border-border dark:bg-surface-elevated dark:text-white"
                  />
                </label>
              </div>
            </div>

            {error && (
              <p role="alert" className="text-sm text-red-600 dark:text-red-400">
                {error}
              </p>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => dialogRef.current?.close()}
                className="font-display min-h-11 rounded-lg border border-gray-200 px-4 text-xs font-semibold tracking-widest text-gray-600 uppercase hover:bg-gray-50 dark:border-border dark:text-gray-300 dark:hover:bg-surface-muted"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting || teams.length === 0}
                className="font-display min-h-11 rounded-lg bg-maroon px-6 text-xs font-semibold tracking-widest text-white uppercase shadow-md transition hover:bg-maroon-light disabled:opacity-50"
              >
                {submitting ? "Creating..." : "Create Event"}
              </button>
            </div>
          </form>
        )}
      </dialog>
    </>
  );
}
