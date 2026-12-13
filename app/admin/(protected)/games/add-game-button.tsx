"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import { toast } from "sonner";
import { CodePanel } from "@/components/admin/code-panel";
import { btn, field } from "@/components/admin/page-template";
import type { TeamOption } from "./types";

/**
 * The ONE "Add game" flow (plan Q. 28). A Game / Meet switch replaces the old "New Game" and
 * "Create Event" dialogs:
 *  - Game: team, opponent (required), date, time, home or away.
 *  - Meet: team, event name (REQUIRED), opponent (optional, for dual meets), date, time.
 * No team is pre-selected. After saving, the crew-code panel opens with the new code.
 */
export function AddGameButton({ teams }: { teams: TeamOption[] }) {
  const router = useRouter();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<"game" | "meet">("game");
  const [teamId, setTeamId] = useState("");
  const [eventName, setEventName] = useState("");
  const [opponent, setOpponent] = useState("");
  const [date, setDate] = useState("");
  const [time, setTime] = useState("");
  const [homeAway, setHomeAway] = useState<"home" | "away">("home");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [created, setCreated] = useState<{ gameId: string; pin: string; title: string; team: string; opponent: string; date: string; startTime: string | null; eventName: string | null } | null>(null);

  useEffect(() => {
    const d = dialogRef.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  function openDialog() {
    setKind("game");
    setTeamId(""); // no team pre-selected on purpose
    setEventName("");
    setOpponent("");
    setDate("");
    setTime("");
    setHomeAway("home");
    setErrors({});
    setSubmitError(null);
    setOpen(true);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    // Field mistakes are shown inline, next to the field.
    const found: Record<string, string> = {};
    if (!teamId) found.team = "Choose a team.";
    if (kind === "meet" && !eventName.trim()) found.eventName = "Enter the event name.";
    if (kind === "game" && !opponent.trim()) found.opponent = "Enter the opponent.";
    if (!date) found.date = "Choose a date.";
    setErrors(found);
    if (Object.keys(found).length > 0) return;

    setSaving(true);
    setSubmitError(null);
    try {
      const res = await fetch("/api/admin/games", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind,
          teamId,
          opponent: opponent.trim(),
          eventName: kind === "meet" ? eventName.trim() : null,
          date,
          startTime: time || null,
          homeAway: kind === "meet" ? "home" : homeAway,
        }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.message ?? "Something went wrong");
      const teamLabel = teams.find((t) => t.teamId === teamId)?.label.replace(/ \(.*\)$/, "") ?? "";
      setCreated({
        gameId: body.gameId,
        pin: body.pin,
        title: "",
        team: teamLabel,
        opponent: opponent.trim() || eventName.trim(),
        date,
        startTime: time || null,
        eventName: kind === "meet" ? eventName.trim() : null,
      });
      setOpen(false);
      toast.success("Game added");
      router.refresh();
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : "Something went wrong");
    } finally {
      setSaving(false);
    }
  }

  const noTeams = teams.length === 0;
  const err = (k: string) => errors[k] && <p role="alert" className="t-label text-danger">{errors[k]}</p>;

  return (
    <>
      <button type="button" onClick={openDialog} className={`${btn.base} ${btn.primary}`}>
        <Plus size={16} aria-hidden="true" />
        Add game
      </button>

      <dialog
        ref={dialogRef}
        aria-labelledby="add-game-title"
        onClose={() => setOpen(false)}
        className="m-auto w-[min(94vw,32rem)] rounded-panel border border-line bg-panel p-0 text-fg shadow-xl backdrop:bg-black/40"
      >
        <form onSubmit={handleSubmit} noValidate className="space-y-4 p-5">
          <h2 id="add-game-title" className="t-section">
            Add game
          </h2>
          {noTeams ? (
            <p className="t-body">
              There are no teams yet.{" "}
              <Link href="/admin/rosters" className="text-link underline">
                Add a team first
              </Link>
              .
            </p>
          ) : (
            <>
              <fieldset className="flex gap-2">
                <legend className="t-label mb-1">What are you adding?</legend>
                {(["game", "meet"] as const).map((k) => (
                  <label key={k} className={`${btn.base} cursor-pointer border ${kind === k ? "border-link bg-raise" : "border-line"}`}>
                    <input type="radio" name="kind" value={k} checked={kind === k} onChange={() => setKind(k)} className="sr-only" />
                    {k === "game" ? "Game" : "Meet"}
                  </label>
                ))}
              </fieldset>

              <label className="t-label block">
                Team
                <select value={teamId} onChange={(e) => setTeamId(e.target.value)} className={`${field} mt-1`}>
                  <option value="">Choose a team</option>
                  {teams.map((t) => (
                    <option key={t.teamId} value={t.teamId}>
                      {t.label}
                    </option>
                  ))}
                </select>
                {err("team")}
              </label>

              {kind === "meet" && (
                <label className="t-label block">
                  Event name
                  <input value={eventName} onChange={(e) => setEventName(e.target.value)} placeholder="Middlesex League Championship" className={`${field} mt-1`} />
                  {err("eventName")}
                </label>
              )}

              <label className="t-label block">
                {kind === "meet" ? "Opponent (optional, for dual meets)" : "Opponent"}
                <input value={opponent} onChange={(e) => setOpponent(e.target.value)} className={`${field} mt-1`} />
                {err("opponent")}
              </label>

              <div className="grid gap-3 sm:grid-cols-2">
                <label className="t-label block">
                  Date
                  <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className={`${field} mt-1`} />
                  {err("date")}
                </label>
                <label className="t-label block">
                  Time (optional)
                  <input type="time" value={time} onChange={(e) => setTime(e.target.value)} className={`${field} mt-1`} />
                </label>
              </div>

              {kind === "game" && (
                <label className="t-label block">
                  Home or away
                  <select value={homeAway} onChange={(e) => setHomeAway(e.target.value as "home" | "away")} className={`${field} mt-1`}>
                    <option value="home">Home</option>
                    <option value="away">Away</option>
                  </select>
                </label>
              )}
            </>
          )}

          {submitError && (
            <p role="alert" className="t-body text-danger">
              {submitError}
            </p>
          )}
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setOpen(false)} className={`${btn.base} ${btn.secondary}`}>
              Cancel
            </button>
            {!noTeams && (
              <button type="submit" disabled={saving} className={`${btn.base} ${btn.primary}`}>
                {saving ? "Saving…" : "Add game"}
              </button>
            )}
          </div>
        </form>
      </dialog>

      {created && (
        <CodePanel
          open
          game={created}
          pin={created.pin}
          title={`Crew code · ${created.team}${created.eventName ? `: ${created.eventName}` : ` vs ${created.opponent}`}`}
          onClose={() => setCreated(null)}
        />
      )}
    </>
  );
}
