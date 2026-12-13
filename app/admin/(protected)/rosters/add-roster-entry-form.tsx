"use client";

import { useRef, useState } from "react";
import { btn, field } from "@/components/admin/page-template";
import { computeGrade } from "@/lib/athlete/grade";

interface SearchMatch {
  athleteId: string;
  firstName: string;
  lastName: string;
  grade: number | null;
}

/** What the workspace needs to know after a successful add (for the "Added Sarah Chen, Grade 11" line). */
export interface AddedAthlete {
  athleteId: string;
  name: string;
  gradeText: string;
}

/** Live preview beside the grad-year box: "Grade 11" or "Alumnus". Null while the box is empty/invalid. */
function gradePreview(classYear: string): string | null {
  if (classYear.trim() === "" || Number.isNaN(Number(classYear))) return null;
  const computed = computeGrade(Number(classYear), new Date());
  if (computed === null) return null;
  return computed.kind === "alumni" ? "Alumnus" : `Grade ${computed.value}`;
}

/**
 * One-at-a-time add row. After a successful add the form clears and the cursor goes back to
 * "First name", so a coach can type a whole roster from the keyboard: name, Tab, name, Tab,
 * year, Tab, number, Enter, repeat.
 * Typing a name + grad year also searches for an existing athlete (same person on another
 * team); a match shows "Use existing" / "Create new instead".
 */
export function AddRosterEntryForm({ teamId, onAdded }: { teamId: string; onAdded: (info: AddedAthlete) => void | Promise<void> }) {
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [classYear, setClassYear] = useState("");
  const [jerseyNumber, setJerseyNumber] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [match, setMatch] = useState<SearchMatch | null>(null);
  const [dismissed, setDismissed] = useState(false);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const firstRef = useRef<HTMLInputElement>(null);

  /** Waits 400 ms after the last keystroke, then looks for an existing athlete with this name + grad year. */
  function scheduleSearch(f: string, l: string, cy: string) {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    setDismissed(false);
    debounceRef.current = setTimeout(async () => {
      if (!f.trim() || !l.trim() || !cy.trim()) {
        setMatch(null);
        return;
      }
      try {
        const res = await fetch(`/api/admin/rosters/search?${new URLSearchParams({ name: `${f} ${l}`, classYear: cy })}`);
        const body = await res.json();
        setMatch(body.match ?? null);
      } catch {
        setMatch(null);
      }
    }, 400);
  }

  async function createNew(reuseAthleteId: string | null) {
    setError(null);
    setSubmitting(true);
    try {
      const res = await fetch("/api/admin/rosters", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          teamId,
          firstName,
          lastName,
          classYear: Number(classYear),
          reuseAthleteId,
          jerseyNumber: jerseyNumber.trim() === "" ? null : Number(jerseyNumber),
        }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.message ?? "Something went wrong");
      const name = match && reuseAthleteId ? `${match.firstName} ${match.lastName}` : `${firstName.trim()} ${lastName.trim()}`;
      const info: AddedAthlete = { athleteId: body.athleteId, name, gradeText: gradePreview(classYear) ?? "no grade" };
      if (debounceRef.current) clearTimeout(debounceRef.current);
      setFirstName("");
      setLastName("");
      setClassYear("");
      setJerseyNumber("");
      setMatch(null);
      setDismissed(false);
      firstRef.current?.focus(); // cursor back to First name, ready for the next athlete
      await onAdded(info);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong");
    } finally {
      setSubmitting(false);
    }
  }

  const lab = "t-label flex flex-col gap-1";
  const preview = gradePreview(classYear);

  return (
    <div className="space-y-3">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void createNew(null);
        }}
        className="grid grid-cols-2 items-start gap-3 sm:grid-cols-[1fr_1fr_8rem_6rem_auto]"
      >
        <label className={lab}>
          First name
          <input
            ref={firstRef}
            value={firstName}
            onChange={(e) => {
              setFirstName(e.target.value);
              scheduleSearch(e.target.value, lastName, classYear);
            }}
            required
            className={field}
          />
        </label>
        <label className={lab}>
          Last name
          <input
            value={lastName}
            onChange={(e) => {
              setLastName(e.target.value);
              scheduleSearch(firstName, e.target.value, classYear);
            }}
            required
            className={field}
          />
        </label>
        <label className={lab}>
          Grad. year
          <input
            type="number"
            inputMode="numeric"
            value={classYear}
            onChange={(e) => {
              setClassYear(e.target.value);
              scheduleSearch(firstName, lastName, e.target.value);
            }}
            required
            className={field}
          />
          {/* A fixed-height line, so the row does not jump when the preview appears. */}
          <span className="min-h-[1.25rem] font-normal text-muted">{preview}</span>
        </label>
        <label className={lab}>
          Number
          <input type="number" inputMode="numeric" value={jerseyNumber} onChange={(e) => setJerseyNumber(e.target.value)} className={field} />
        </label>
        <button type="submit" disabled={submitting} className={`${btn.base} ${btn.primary} col-span-2 self-end sm:col-span-1`}>
          {submitting ? "Adding…" : "Add"}
        </button>
      </form>
      {error && (
        <p role="alert" className="t-body text-danger">
          {error}
        </p>
      )}

      {match && !dismissed && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-l-4 border-warning bg-warning-bg px-4 py-3">
          <p className="t-body">
            Already in the system: <span className="font-semibold">{match.firstName} {match.lastName}</span> (Grade {match.grade ?? "—"})
          </p>
          <div className="flex gap-2">
            <button type="button" onClick={() => void createNew(match.athleteId)} disabled={submitting} className={`${btn.base} ${btn.secondary}`}>
              Use existing
            </button>
            <button type="button" onClick={() => setDismissed(true)} className={`${btn.base} ${btn.secondary}`}>
              Create new instead
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
