"use client";

import { useState } from "react";
import Link from "next/link";
import type { AdminRosterEntry } from "@/lib/db/roster-admin";
import { undoToast } from "@/components/admin/undo-toast";

// Edit boxes are wide enough to type in and wrap onto new lines on a phone.
const INPUT_SM = "min-h-11 w-full min-w-0 rounded-ctl border border-muted bg-raise px-2 text-[15px] text-fg";
const SMALL_BUTTON = "t-button min-h-11 rounded-ctl border border-line bg-panel px-3 text-fg hover:bg-raise disabled:opacity-50";

/** One roster line with inline edit (grade, jersey number) and remove (T021). */
export function RosterEntryRow({
  teamId,
  teamLabel,
  entry,
  highlighted,
  onChanged,
}: {
  teamId: string;
  teamLabel: string;
  entry: AdminRosterEntry;
  /** True for the row just added, so it is easy to spot. */
  highlighted: boolean;
  /** Called after any change so the workspace re-fetches the roster (no page reload). */
  onChanged: () => void | Promise<void>;
}) {
  const [editing, setEditing] = useState(false);
  const [firstName, setFirstName] = useState(entry.firstName);
  const [lastName, setLastName] = useState(entry.lastName);
  const [grade, setGrade] = useState(String(entry.grade ?? 9));
  const [classYear, setClassYear] = useState(
    entry.classYear === null ? "" : String(entry.classYear),
  );
  const [jerseyNumber, setJerseyNumber] = useState(
    entry.jerseyNumber === null ? "" : String(entry.jerseyNumber),
  );
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const hasClassYear = entry.classYear !== null;

  async function handleSave() {
    setError(null);
    setPending(true);
    try {
      const response = await fetch(
        `/api/admin/rosters/${teamId}/${entry.athleteId}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            firstName,
            lastName,
            // FR-003: grade is a no-op once classYear is set (service layer
            // enforces this too) — only send it when this athlete has no
            // classYear on record and isn't getting one in this same edit.
            ...(hasClassYear || classYear.trim() !== ""
              ? {}
              : { grade: Number(grade) }),
            ...(classYear.trim() !== ""
              ? { classYear: Number(classYear) }
              : {}),
            jerseyNumber:
              jerseyNumber.trim() === "" ? null : Number(jerseyNumber),
          }),
        },
      );
      const body = await response.json();
      if (!response.ok) {
        throw new Error(body.message ?? "Something went wrong");
      }
      setEditing(false);
      await onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong");
    } finally {
      setPending(false);
    }
  }

  /** T1.6: flips the athlete's "hidden from public site" switch (saved immediately, no Save button). */
  async function handleToggleHidden() {
    setError(null);
    setPending(true);
    try {
      const response = await fetch(
        `/api/admin/rosters/${teamId}/${entry.athleteId}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ isHidden: !entry.isHidden }),
        },
      );
      const body = await response.json();
      if (!response.ok) {
        throw new Error(body.message ?? "Something went wrong");
      }
      await onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong");
    } finally {
      setPending(false);
    }
  }

  /**
   * Remove happens at once, then a 6-second Undo toast appears. Undo re-adds the SAME athlete
   * (reuseAthleteId) with the same number and goalie flag, so nothing is lost.
   */
  async function handleRemove() {
    setError(null);
    setPending(true);
    try {
      const response = await fetch(`/api/admin/rosters/${teamId}/${entry.athleteId}`, { method: "DELETE" });
      if (!response.ok) {
        const body = await response.json();
        throw new Error(body.message ?? "Something went wrong");
      }
      await onChanged();
      undoToast(`Removed ${entry.firstName} ${entry.lastName} from ${teamLabel}`, async () => {
        await fetch("/api/admin/rosters", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            teamId,
            firstName: entry.firstName,
            lastName: entry.lastName,
            classYear: entry.classYear ?? 0,
            reuseAthleteId: entry.athleteId,
            jerseyNumber: entry.jerseyNumber,
            isGoalie: entry.isGoalie,
          }),
        });
        await onChanged();
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong");
    } finally {
      setPending(false);
    }
  }

  if (editing) {
    return (
      <li className="grid grid-cols-2 items-end gap-3 border-b border-line py-3 sm:grid-cols-3 lg:grid-cols-[repeat(5,minmax(0,1fr))_auto]">
        <label className="t-label flex flex-col gap-1">
          First name
          <input
            type="text"
            value={firstName}
            onChange={(e) => setFirstName(e.target.value)}
            required
            className={INPUT_SM}
          />
        </label>
        <label className="t-label flex flex-col gap-1">
          Last name
          <input
            type="text"
            value={lastName}
            onChange={(e) => setLastName(e.target.value)}
            required
            className={INPUT_SM}
          />
        </label>
        {hasClassYear ? (
          <label className="t-label flex flex-col gap-1">
            Grad. year
            <input
              type="number"
              value={classYear}
              onChange={(e) => setClassYear(e.target.value)}
              className={INPUT_SM}
            />
          </label>
        ) : (
          <>
            <label className="t-label flex flex-col gap-1">
              Grade
              <select
                value={grade}
                onChange={(e) => setGrade(e.target.value)}
                className={INPUT_SM}
              >
                <option value="9">9</option>
                <option value="10">10</option>
                <option value="11">11</option>
                <option value="12">12</option>
              </select>
            </label>
            <label className="t-label flex flex-col gap-1">
              Grad. year (optional)
              <input
                type="number"
                value={classYear}
                onChange={(e) => setClassYear(e.target.value)}
                className={INPUT_SM}
              />
            </label>
          </>
        )}
        <label className="t-label flex flex-col gap-1">
          #
          <input
            type="number"
            value={jerseyNumber}
            onChange={(e) => setJerseyNumber(e.target.value)}
            className={INPUT_SM}
          />
        </label>
        <div className="col-span-full flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={handleSave}
          disabled={pending}
          className={SMALL_BUTTON}
        >
          Save
        </button>
        <button
          type="button"
          onClick={() => setEditing(false)}
          className={SMALL_BUTTON}
        >
          Cancel
        </button>
        </div>
        {error && (
          <p role="alert" className="t-body w-full text-danger">
            {error}
          </p>
        )}
      </li>
    );
  }

  return (
    <li className={`flex flex-wrap items-center justify-between gap-3 border-b border-line py-2 ${highlighted ? "bg-raise" : ""}`}>
      <span className="t-body">
        <span className="font-semibold">
          {entry.firstName} {entry.lastName}
        </span>
        {entry.isHidden && (
          <span className="t-label ml-2 rounded-chip border border-line px-1.5 py-0.5">
            Hidden from public
          </span>
        )}
        <span className="ml-2 text-muted">
          {entry.isAlumnus ? "Alumnus" : `Grade ${entry.grade ?? "—"}`}
          {entry.jerseyNumber !== null ? ` · #${entry.jerseyNumber}` : ""}
        </span>
      </span>
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => setEditing(true)}
          className={SMALL_BUTTON}
        >
          Edit
        </button>
        {/* Full athlete page: photos, nicknames, public-profile preview, merge. */}
        <Link href={`/admin/athletes/${entry.athleteId}`} className={`${SMALL_BUTTON} inline-flex items-center`}>
          Profile
        </Link>
        <button
          type="button"
          onClick={handleToggleHidden}
          disabled={pending}
          className={SMALL_BUTTON}
        >
          {entry.isHidden ? "Show on public site" : "Hide from public site"}
        </button>
        <button
          type="button"
          onClick={handleRemove}
          disabled={pending}
          className={`${SMALL_BUTTON} text-danger`}
        >
          Remove
        </button>
      </div>
      {error && (
        <p role="alert" className="t-body w-full text-danger">
          {error}
        </p>
      )}
    </li>
  );
}
