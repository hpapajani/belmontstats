"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

/**
 * Admin-panel-ux delete-game feature: soft-delete, confirmation-gated —
 * same "no single-click destructive action" pattern as RevokeOnlyButton.
 * The game and its stats/audit trail aren't actually erased (deleteGame()
 * just sets deletedAt), but from the admin's perspective this reads as a
 * real, consequential deletion, so it gets the same confirm dialog.
 */
export function DeleteGameButton({
  gameId,
  onDeleted,
}: {
  gameId: string;
  onDeleted?: () => void;
}) {
  const router = useRouter();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function openConfirm() {
    setError(null);
    dialogRef.current?.showModal();
  }

  async function confirmDelete() {
    setPending(true);
    setError(null);
    try {
      const response = await fetch(`/api/admin/games/${gameId}`, {
        method: "DELETE",
      });
      const body = await response.json();
      if (!response.ok) {
        throw new Error(body.message ?? "Something went wrong");
      }
      toast.success("Game deleted");
      dialogRef.current?.close();
      onDeleted?.();
      router.refresh();
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Something went wrong";
      setError(msg);
      toast.error("Failed to delete game", { description: msg });
    } finally {
      setPending(false);
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={openConfirm}
        className="font-display min-h-9 rounded-lg border border-red-200 px-4 text-xs font-semibold tracking-widest text-red-700 uppercase hover:bg-red-50"
      >
        Delete game
      </button>
      <dialog
        ref={dialogRef}
        id={`delete-confirm-${gameId}`}
        onClose={() => setError(null)}
        className="m-auto w-full max-w-sm rounded-2xl border border-gray-100 p-6 shadow-xl backdrop:bg-black/40"
      >
        <h2 className="font-display text-lg font-semibold tracking-wide text-navy uppercase">
          Delete this game?
        </h2>
        <p className="mt-3 text-sm text-gray-600">
          It will disappear from the schedule, box score, and search
          immediately, and the stats crew won&apos;t be able to submit for it
          anymore. Recorded stats and the audit trail aren&apos;t erased.
        </p>
        {error && (
          <p role="alert" className="mt-3 text-sm text-red-600">
            {error}
          </p>
        )}
        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={() => dialogRef.current?.close()}
            className="font-display min-h-11 rounded-lg border border-gray-200 px-4 text-xs font-semibold tracking-widest text-gray-600 uppercase hover:bg-gray-50"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={confirmDelete}
            disabled={pending}
            className="font-display min-h-11 rounded-lg bg-red-700 px-6 text-xs font-semibold tracking-widest text-white uppercase shadow-md transition hover:bg-red-800 disabled:opacity-50"
          >
            {pending ? "Deleting..." : "Delete game"}
          </button>
        </div>
      </dialog>
    </>
  );
}
