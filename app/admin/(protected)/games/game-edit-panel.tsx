"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Pencil } from "lucide-react";
import { toast } from "sonner";
import { RevokePinButton } from "./revoke-pin-button";
import { RevokeOnlyButton } from "./revoke-only-button";
import { DeleteGameButton } from "./delete-game-button";
import type { EditableGame } from "./types";

export type { EditableGame };

/**
 * FR-001-007 (003-v3-roadmap/admin-panel-ux): native `<dialog>` edit
 * panel, same focus-trap precedent as `EditGameButton`/`AdminNav`.
 * Opponent/date/home-away/event-name/start-time/scores fields plus the PIN section
 * (Regenerate primary, Revoke secondary and confirmation-gated).
 */
export function GameEditPanel({ game }: { game: EditableGame }) {
  const router = useRouter();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [eventName, setEventName] = useState(game.eventName ?? "");
  const [opponent, setOpponent] = useState(game.opponent);
  const [date, setDate] = useState(game.date);
  const [startTime, setStartTime] = useState(game.startTime ?? "");
  const [homeAway, setHomeAway] = useState(game.homeAway);
  const [teamScore, setTeamScore] = useState(
    game.teamScore != null ? String(game.teamScore) : "",
  );
  const [opponentScore, setOpponentScore] = useState(
    game.opponentScore != null ? String(game.opponentScore) : "",
  );
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  function openDialog() {
    setEventName(game.eventName ?? "");
    setOpponent(game.opponent);
    setDate(game.date);
    setStartTime(game.startTime ?? "");
    setHomeAway(game.homeAway);
    setTeamScore(game.teamScore != null ? String(game.teamScore) : "");
    setOpponentScore(
      game.opponentScore != null ? String(game.opponentScore) : "",
    );
    setError(null);
    dialogRef.current?.showModal();
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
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

      const response = await fetch(`/api/admin/games/${game.gameId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          eventName: eventName.trim() || null,
          opponent: opponent.trim(),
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
      toast.success("Game details updated", {
        description: `${game.team} vs ${opponent.trim()} (${date})`,
      });
      dialogRef.current?.close();
      router.refresh();
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Something went wrong";
      setError(msg);
      toast.error("Failed to save game edits", { description: msg });
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={openDialog}
        aria-label={`Edit ${game.team} vs ${game.opponent}`}
        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-gray-200 bg-white text-navy transition hover:bg-gray-50 dark:border-border dark:bg-surface-card dark:text-white dark:hover:bg-surface-elevated"
      >
        <Pencil size={14} />
      </button>
      <dialog
        ref={dialogRef}
        onClose={() => setError(null)}
        className="m-auto w-full max-w-lg rounded-2xl border border-gray-100 bg-white p-6 shadow-xl backdrop:bg-black/40 dark:border-border dark:bg-surface-card dark:text-white"
      >
        <h2 className="font-display text-lg font-semibold tracking-wide text-navy uppercase dark:text-white">
          Edit game: {game.team}
        </h2>
        <form onSubmit={handleSave} className="mt-4 space-y-4">
          <label className="flex flex-col gap-1 text-xs font-semibold text-gray-600 dark:text-gray-300">
            Event Name (Optional for meets, tournaments, invitationals)
            <input
              value={eventName}
              onChange={(e) => setEventName(e.target.value)}
              placeholder="e.g. Middlesex League Championship"
              className="min-h-11 rounded-lg border border-gray-200 bg-gray-50 px-3 text-base outline-none focus:border-maroon dark:border-border dark:bg-surface-elevated dark:text-white"
            />
          </label>
          <label className="flex flex-col gap-1 text-xs font-semibold text-gray-600 dark:text-gray-300">
            Opponent
            <input
              value={opponent}
              onChange={(e) => setOpponent(e.target.value)}
              required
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
                placeholder="e.g. 3:30 PM"
                className="min-h-11 rounded-lg border border-gray-200 bg-gray-50 px-3 text-base outline-none focus:border-maroon dark:border-border dark:bg-surface-elevated dark:text-white"
              />
            </label>
          </div>
          <label className="flex flex-col gap-1 text-xs font-semibold text-gray-600 dark:text-gray-300">
            Home / Away
            <select
              value={homeAway}
              onChange={(e) => setHomeAway(e.target.value as "home" | "away")}
              className="min-h-11 rounded-lg border border-gray-200 bg-gray-50 px-3 text-base outline-none focus:border-maroon dark:border-border dark:bg-surface-elevated dark:text-white"
            >
              <option value="home">Home</option>
              <option value="away">Away</option>
            </select>
          </label>
          <div className="border-t border-gray-100 pt-3 dark:border-border">
            <span className="font-display block text-xs font-semibold tracking-wider text-navy uppercase dark:text-white">
              Meet / Game Scores (Optional, dual meet W/L tracking)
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
              disabled={saving}
              className="font-display min-h-11 rounded-lg bg-maroon px-6 text-xs font-semibold tracking-widest text-white uppercase shadow-md transition hover:bg-maroon-light disabled:opacity-50"
            >
              {saving ? "Saving..." : "Save"}
            </button>
          </div>
        </form>

        <div className="mt-6 border-t border-gray-100 pt-4 dark:border-border">
          <h3 className="font-display text-xs font-semibold tracking-widest text-navy uppercase dark:text-white">
            Access PIN
          </h3>
          <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
            {game.pinStatus === "revoked"
              ? "This game currently has no working PIN. The stats crew cannot enter data until you regenerate one."
              : "PINs cannot be viewed after creation (stored as a one-way hash). Click Regenerate to issue a new working code."}
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <RevokePinButton gameId={game.gameId} />
            <RevokeOnlyButton gameId={game.gameId} />
          </div>
        </div>

        <div className="mt-6 border-t border-gray-100 pt-4 dark:border-border">
          <h3 className="font-display text-xs font-semibold tracking-widest text-red-700 uppercase dark:text-red-400">
            Danger zone
          </h3>
          <div className="mt-3">
            <DeleteGameButton
              gameId={game.gameId}
              onDeleted={() => dialogRef.current?.close()}
            />
          </div>
        </div>
      </dialog>
    </>
  );
}
