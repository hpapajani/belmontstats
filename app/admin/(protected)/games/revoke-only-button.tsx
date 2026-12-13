"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

/**
 * FR-007 (003-v3-roadmap/admin-panel-ux): true revoke-without-reissue —
 * visually secondary to Regenerate, and only fires after an explicit
 * confirmation stating the consequence. Never a single-click action.
 */
export function RevokeOnlyButton({
  gameId,
  onRevoked,
}: {
  gameId: string;
  onRevoked?: () => void;
}) {
  const router = useRouter();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function openConfirm() {
    setError(null);
    dialogRef.current?.showModal();
  }

  async function confirmRevoke() {
    setPending(true);
    setError(null);
    try {
      const response = await fetch(`/api/admin/games/${gameId}/revoke`, {
        method: "POST",
      });
      const body = await response.json();
      if (!response.ok) {
        throw new Error(body.message ?? "Something went wrong");
      }
      toast.success("PIN revoked", {
        description: "No access code is active for this game.",
      });
      dialogRef.current?.close();
      onRevoked?.();
      router.refresh();
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Something went wrong";
      setError(msg);
      toast.error("Failed to revoke PIN", { description: msg });
    } finally {
      setPending(false);
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={openConfirm}
        className="font-display min-h-9 rounded-lg border border-gray-200 px-4 text-xs font-semibold tracking-widest text-maroon uppercase hover:bg-gray-50"
      >
        Revoke (no reissue)
      </button>
      <dialog
        ref={dialogRef}
        id={`revoke-confirm-${gameId}`}
        onClose={() => setError(null)}
        className="m-auto w-full max-w-sm rounded-2xl border border-gray-100 p-6 shadow-xl backdrop:bg-black/40"
      >
        <h2 className="font-display text-lg font-semibold tracking-wide text-navy uppercase">
          Revoke this PIN?
        </h2>
        <p className="mt-3 text-sm text-gray-600">
          No new access code will be issued. The stats crew cannot
          enter data for this game until an admin regenerates a
          PIN. This cannot be undone.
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
            onClick={confirmRevoke}
            disabled={pending}
            className="font-display min-h-11 rounded-lg bg-maroon px-6 text-xs font-semibold tracking-widest text-white uppercase shadow-md transition hover:bg-maroon-light disabled:opacity-50"
          >
            {pending ? "Revoking..." : "Revoke, no reissue"}
          </button>
        </div>
      </dialog>
    </>
  );
}
