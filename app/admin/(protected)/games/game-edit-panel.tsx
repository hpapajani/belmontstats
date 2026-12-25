"use client";

import { useEffect, useId, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { X } from "lucide-react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/admin/confirm-dialog";
import { btn, field } from "@/components/admin/page-template";
import { gameFullTitle } from "@/lib/admin/game-label";
import { formatWhen, normalizeStartTime } from "@/lib/admin/format";
import type { AdminGameRow } from "./types";

/**
 * The edit dialog, in two parts (plan Q. 31):
 *  - DETAILS: opponent, date, time, scores. One Save button pinned at the bottom. Leaving with
 *    unsaved changes asks "Discard changes?".
 *  - CREW ACCESS: Show code, Replace code, Turn off code and Edit stats. Each one happens
 *    immediately and has its own confirmation, so it does not depend on Save.
 * Delete lives under "More" and asks with the exact game's name.
 *
 * It is a "controlled" component: the parent (GameActions) decides when it is `open`, and this
 * file only reports back through `onClose` and the `on...` callbacks.
 */
export function GameEditPanel({
  game,
  open,
  onClose,
  onShowCode,
  onReplaceCode,
  onTurnOffCode,
  onGetCode,
  onDelete,
}: {
  game: AdminGameRow;
  open: boolean;
  onClose: () => void;
  onShowCode: () => void;
  onReplaceCode: () => void;
  onTurnOffCode: () => void;
  onGetCode: () => void;
  onDelete: () => void;
}) {
  const router = useRouter();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const uid = useId(); // unique ids: the same game can appear twice on the page
  const initial = {
    eventName: game.eventName ?? "",
    opponent: game.opponent,
    date: game.date,
    startTime: normalizeStartTime(game.startTime) ?? "",
    homeAway: game.homeAway,
    teamScore: game.teamScore != null ? String(game.teamScore) : "",
    opponentScore: game.opponentScore != null ? String(game.opponentScore) : "",
  };
  const [form, setForm] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);

  const dirty = JSON.stringify(form) !== JSON.stringify(initial);
  const set = <K extends keyof typeof form>(k: K, v: (typeof form)[K]) => setForm((f) => ({ ...f, [k]: v }));

  // Open/close the native dialog; reset the form each time it opens.
  useEffect(() => {
    const d = dialogRef.current;
    if (!d) return;
    if (open && !d.open) {
      setForm(initial);
      setError(null);
      setMoreOpen(false);
      d.showModal();
    }
    if (!open && d.open) d.close();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  /** Every way of leaving (Cancel, X, Escape) goes through here so unsaved changes are never lost silently. */
  function requestClose() {
    if (dirty) setConfirmDiscard(true);
    else onClose();
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const num = (s: string) => (s.trim() === "" ? null : Number(s));
    const ts = num(form.teamScore);
    const os = num(form.opponentScore);
    if ((ts !== null && (!Number.isInteger(ts) || ts < 0)) || (os !== null && (!Number.isInteger(os) || os < 0))) {
      setError("Scores must be whole numbers, 0 or higher.");
      return;
    }
    if (!form.opponent.trim()) {
      setError("Opponent is required.");
      return;
    }
    setSaving(true);
    try {
      const res = await fetch(`/api/admin/games/${game.gameId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          eventName: form.eventName.trim() || null,
          opponent: form.opponent.trim(),
          date: form.date,
          startTime: form.startTime || null,
          homeAway: form.homeAway,
          teamScore: ts,
          opponentScore: os,
        }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.message ?? "Something went wrong");
      toast.success("Game updated");
      onClose();
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong");
    } finally {
      setSaving(false);
    }
  }

  const code = game.codeState;
  return (
    <>
      <dialog
        ref={dialogRef}
        aria-labelledby={`edit-title-${uid}`}
        onCancel={(e) => {
          e.preventDefault(); // Escape asks "Discard changes?" instead of closing outright
          requestClose();
        }}
        onClose={() => {
          // The browser closed it (not through our own onClose): keep the parent in step.
          if (open) onClose();
        }}
        className="m-auto max-h-[90vh] flex-col open:flex w-[min(94vw,40rem)] rounded-panel border border-line bg-panel p-0 text-fg shadow-xl backdrop:bg-black/40"
      >
        <div className="flex items-start justify-between gap-3 border-b border-line p-5">
          <h2 id={`edit-title-${uid}`} className="t-section">
            {gameFullTitle(game)}
          </h2>
          <button type="button" onClick={requestClose} aria-label="Close" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-ctl hover:bg-raise">
            <X size={20} aria-hidden="true" />
          </button>
        </div>

        <div className="space-y-6 overflow-y-auto p-5">
          <section aria-labelledby={`details-${uid}`}>
            <h3 id={`details-${uid}`} className="t-section mb-3">
              Details
            </h3>
            <form id={`edit-form-${uid}`} onSubmit={handleSave} className="grid gap-3 sm:grid-cols-2">
              {game.eventName !== null && (
                <label className="t-label sm:col-span-2">
                  Event name
                  <input value={form.eventName} onChange={(e) => set("eventName", e.target.value)} className={`${field} mt-1`} />
                </label>
              )}
              <label className="t-label">
                Opponent
                <input value={form.opponent} onChange={(e) => set("opponent", e.target.value)} required className={`${field} mt-1`} />
              </label>
              <label className="t-label">
                Date
                <input type="date" value={form.date} onChange={(e) => set("date", e.target.value)} required className={`${field} mt-1`} />
              </label>
              <label className="t-label">
                Time
                <input type="time" value={form.startTime} onChange={(e) => set("startTime", e.target.value)} className={`${field} mt-1`} />
              </label>
              <label className="t-label">
                Home or away
                <select value={form.homeAway} onChange={(e) => set("homeAway", e.target.value as "home" | "away")} className={`${field} mt-1`}>
                  <option value="home">Home</option>
                  <option value="away">Away</option>
                </select>
              </label>
              <label className="t-label">
                Our score
                <input type="number" min="0" step="1" inputMode="numeric" value={form.teamScore} onChange={(e) => set("teamScore", e.target.value)} className={`${field} mt-1`} />
              </label>
              <label className="t-label">
                Their score
                <input type="number" min="0" step="1" inputMode="numeric" value={form.opponentScore} onChange={(e) => set("opponentScore", e.target.value)} className={`${field} mt-1`} />
              </label>
              {error && (
                <p role="alert" className="t-body text-danger sm:col-span-2">
                  {error}
                </p>
              )}
            </form>
          </section>

          <section aria-labelledby={`crew-${uid}`} className="border-t border-line pt-5">
            <h3 id={`crew-${uid}`} className="t-section">
              Crew access
            </h3>
            <p className="t-label mb-3">These happen right away, without pressing Save.</p>
            {code === "not_applicable" ? (
              <p className="t-body text-muted">This game does not use a crew code.</p>
            ) : (
              <div className="space-y-3">
                <p className="t-body">
                  {code === "none" && "No code issued yet."}
                  {code === "issued" && `Code issued ${formatWhen(game.codeIssuedAt ? new Date(game.codeIssuedAt) : null)}.`}
                  {code === "revoked" && "The code is turned off. The crew cannot enter stats."}
                </p>
                <div className="flex flex-wrap gap-2">
                  {code === "none" && (
                    <button type="button" onClick={onGetCode} className={`${btn.base} ${btn.secondary}`}>
                      Get crew code
                    </button>
                  )}
                  {code === "issued" && (
                    <button type="button" onClick={onShowCode} className={`${btn.base} ${btn.secondary}`}>
                      Show code
                    </button>
                  )}
                  {(code === "issued" || code === "revoked") && (
                    <button type="button" onClick={onReplaceCode} className={`${btn.base} ${btn.secondary}`}>
                      Replace code
                    </button>
                  )}
                  {code === "issued" && (
                    <button type="button" onClick={onTurnOffCode} className={`${btn.base} ${btn.secondary}`}>
                      Turn off code
                    </button>
                  )}
                </div>
              </div>
            )}
            <p className="mt-4">
              <a href={`/entry/${game.gameId}`} className={`${btn.base} ${btn.secondary}`}>
                Edit stats
              </a>
              <span className="t-label ml-3">Opens stat entry. No code needed for admins.</span>
            </p>
          </section>

          <section className="border-t border-line pt-5">
            <button type="button" aria-expanded={moreOpen} onClick={() => setMoreOpen((m) => !m)} className={`${btn.base} ${btn.quiet}`}>
              More {moreOpen ? "▴" : "▾"}
            </button>
            {moreOpen && (
              <div className="mt-2">
                <button type="button" onClick={onDelete} className={`${btn.base} ${btn.danger}`}>
                  Delete game
                </button>
              </div>
            )}
          </section>
        </div>

        <div className="flex justify-end gap-2 border-t border-line bg-panel p-4">
          <button type="button" onClick={requestClose} className={`${btn.base} ${btn.secondary}`}>
            Cancel
          </button>
          <button type="submit" form={`edit-form-${uid}`} disabled={saving || !dirty} className={`${btn.base} ${btn.primary}`}>
            {saving ? "Saving…" : "Save"}
          </button>
        </div>
      </dialog>

      <ConfirmDialog
        open={confirmDiscard}
        title="Discard changes?"
        consequence="You changed some details and did not save them."
        confirmLabel="Discard changes"
        onCancel={() => setConfirmDiscard(false)}
        onConfirm={() => {
          setConfirmDiscard(false);
          onClose();
        }}
      />
    </>
  );
}
