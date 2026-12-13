"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { btn, field } from "@/components/admin/page-template";
import { defaultSeason, type TeamChoice } from "@/lib/admin/team-choices";

const THIS_YEAR = new Date().getFullYear();
const YEARS = [THIS_YEAR - 1, THIS_YEAR, THIS_YEAR + 1, THIS_YEAR + 2];

/**
 * "Add team" pop-up. One dropdown of REAL teams ("Girls Field Hockey"), each listed once, and
 * the season already filled in (from the sport's own season when the config knows it, otherwise
 * from today's date). A season type + year, not free text, so a typo can never create a
 * duplicate season.
 */
export function AddTeamDialog({ open, onClose, choices }: { open: boolean; onClose: () => void; choices: TeamChoice[] }) {
  const router = useRouter();
  const ref = useRef<HTMLDialogElement>(null);
  const [teamKey, setTeamKey] = useState("");
  const [seasonType, setSeasonType] = useState<"fall" | "winter" | "spring">("fall");
  const [year, setYear] = useState(THIS_YEAR);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) {
      const d0 = defaultSeason();
      setTeamKey("");
      setSeasonType(d0.seasonType);
      setYear(d0.year);
      setError(null);
      d.showModal();
    }
    if (!open && d.open) d.close();
  }, [open]);

  function pickTeam(key: string) {
    setTeamKey(key);
    const choice = choices.find((c) => c.key === key);
    // Fill the season from the sport itself when we know it (basketball is a winter sport).
    if (choice?.season) {
      setSeasonType(choice.season);
      const d0 = defaultSeason();
      setYear(choice.season === "winter" ? d0.year : THIS_YEAR);
    }
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const choice = choices.find((c) => c.key === teamKey);
    if (!choice) {
      setError("Choose a team.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/admin/season-teams", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sport: choice.sport, gender: choice.gender, seasonType, year }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.message ?? "Something went wrong");
      toast.success(`${choice.label} added and live on the public site`);
      onClose();
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong");
    } finally {
      setBusy(false);
    }
  }

  return (
    <dialog
      ref={ref}
      aria-labelledby="add-team-title"
      onClose={onClose}
      className="m-auto w-[min(94vw,28rem)] rounded-panel border border-line bg-panel p-0 text-fg shadow-xl backdrop:bg-black/40"
    >
      <form onSubmit={submit} className="space-y-4 p-5">
        <h2 id="add-team-title" className="t-section">
          Add team
        </h2>
        <label className="t-label block">
          Team
          <select value={teamKey} onChange={(e) => pickTeam(e.target.value)} className={`${field} mt-1`}>
            <option value="">Choose a team</option>
            {choices.map((c) => (
              <option key={c.key} value={c.key}>
                {c.label}
              </option>
            ))}
          </select>
        </label>
        <div className="grid grid-cols-2 gap-3">
          <label className="t-label block">
            Season
            <select value={seasonType} onChange={(e) => setSeasonType(e.target.value as typeof seasonType)} className={`${field} mt-1`}>
              <option value="fall">Fall</option>
              <option value="winter">Winter</option>
              <option value="spring">Spring</option>
            </select>
          </label>
          <label className="t-label block">
            Year
            <select value={year} onChange={(e) => setYear(Number(e.target.value))} className={`${field} mt-1`}>
              {YEARS.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
          </label>
        </div>
        {error && (
          <p role="alert" className="t-body text-danger">
            {error}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className={`${btn.base} ${btn.secondary}`}>
            Cancel
          </button>
          <button type="submit" disabled={busy} className={`${btn.base} ${btn.primary}`}>
            {busy ? "Adding…" : "Add team"}
          </button>
        </div>
      </form>
    </dialog>
  );
}
