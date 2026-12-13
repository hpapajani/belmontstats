"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { computeGrade } from "@/lib/athlete/grade";

const LABEL = "flex flex-col gap-1 text-xs font-semibold text-gray-600";
const INPUT =
  "min-h-11 rounded-lg border border-gray-200 bg-gray-50 px-3 text-base outline-none focus:border-maroon";
const PRIMARY_BUTTON =
  "font-display min-h-11 rounded-lg bg-maroon px-6 text-xs font-semibold tracking-widest text-white uppercase shadow-md transition hover:bg-maroon-light disabled:opacity-50";
const SECONDARY_BUTTON =
  "font-display min-h-11 rounded-lg border border-gray-200 bg-white px-4 text-xs font-semibold tracking-widest text-navy uppercase hover:bg-gray-50";

interface SearchMatch {
  athleteId: string;
  firstName: string;
  lastName: string;
  grade: number | null;
}

/** Live preview text shown beside the graduation-year input (003-v3-roadmap/class-year-alumni-model FR-002). */
function gradePreview(classYear: string): string | null {
  if (classYear.trim() === "" || Number.isNaN(Number(classYear))) {
    return null;
  }
  const computed = computeGrade(Number(classYear), new Date());
  if (computed === null) {
    return null;
  }
  return computed.kind === "alumni" ? "Alumnus" : `Grade ${computed.value}`;
}

/**
 * One-at-a-time add-athlete form (T021, T029, FR-007, FR-021, FR-022
 * AMENDED). Fires the search/reuse check on name-blur/debounce once
 * grade is filled — a match shows a suggestion card ("Use existing"
 * immediately adds and clears the form; "Create new instead" dismisses
 * it and creates a new Athlete as normal).
 */
export function AddRosterEntryForm({ teamId }: { teamId: string }) {
  const router = useRouter();
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [classYear, setClassYear] = useState("");
  const [jerseyNumber, setJerseyNumber] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [match, setMatch] = useState<SearchMatch | null>(null);
  const [dismissed, setDismissed] = useState(false);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  /**
   * Dedup search now keys on classYear, not grade (FR-009) — a stable
   * identity that doesn't drift year to year. Without a classYear entered
   * there's no reliable key to search on, so the check is simply skipped
   * (spec.md Assumptions: an accepted limitation, not a bug).
   */
  function scheduleSearch(nextFirst: string, nextLast: string, nextClassYear: string) {
    if (debounceRef.current) {
      clearTimeout(debounceRef.current);
    }
    setDismissed(false);
    debounceRef.current = setTimeout(async () => {
      if (
        nextFirst.trim().length === 0 ||
        nextLast.trim().length === 0 ||
        nextClassYear.trim().length === 0
      ) {
        setMatch(null);
        return;
      }
      const params = new URLSearchParams({
        name: `${nextFirst} ${nextLast}`,
        classYear: nextClassYear,
      });
      try {
        const response = await fetch(`/api/admin/rosters/search?${params}`);
        const body = await response.json();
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
      const response = await fetch("/api/admin/rosters", {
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
      const body = await response.json();
      if (!response.ok) {
        throw new Error(body.message ?? "Something went wrong");
      }
      setFirstName("");
      setLastName("");
      setClassYear("");
      setJerseyNumber("");
      setMatch(null);
      setDismissed(false);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    await createNew(null);
  }

  return (
    <div className="space-y-3">
      <form
        onSubmit={handleSubmit}
        className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_1fr_auto_auto_auto]"
      >
        <label htmlFor="firstName" className={LABEL}>
          First name
          <input
            id="firstName"
            value={firstName}
            onChange={(e) => {
              setFirstName(e.target.value);
              scheduleSearch(e.target.value, lastName, classYear);
            }}
            required
            className={INPUT}
          />
        </label>
        <label htmlFor="lastName" className={LABEL}>
          Last name
          <input
            id="lastName"
            value={lastName}
            onChange={(e) => {
              setLastName(e.target.value);
              scheduleSearch(firstName, e.target.value, classYear);
            }}
            required
            className={INPUT}
          />
        </label>
        <label htmlFor="classYear" className={LABEL}>
          Grad. year
          <input
            id="classYear"
            type="number"
            value={classYear}
            onChange={(e) => {
              setClassYear(e.target.value);
              scheduleSearch(firstName, lastName, e.target.value);
            }}
            required
            className={`${INPUT} w-24`}
          />
          {gradePreview(classYear) && (
            <span className="text-xs font-normal text-gray-500">
              {gradePreview(classYear)}
            </span>
          )}
        </label>
        <label htmlFor="jerseyNumber" className={LABEL}>
          # (optional)
          <input
            id="jerseyNumber"
            type="number"
            value={jerseyNumber}
            onChange={(e) => setJerseyNumber(e.target.value)}
            className={`${INPUT} w-20`}
          />
        </label>
        <button
          type="submit"
          disabled={submitting}
          className={`${PRIMARY_BUTTON} self-end`}
        >
          {submitting ? "Adding..." : "Add"}
        </button>
        {error && (
          <p role="alert" className="col-span-full text-sm text-red-600">
            {error}
          </p>
        )}
      </form>

      {match && !dismissed && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 p-3">
          <p className="text-sm text-gray-700">
            Found an existing athlete:{" "}
            <span className="font-semibold text-navy">
              {match.firstName} {match.lastName}
            </span>{" "}
            (Grade {match.grade ?? "—"})
          </p>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => createNew(match.athleteId)}
              disabled={submitting}
              className={SECONDARY_BUTTON}
            >
              Use existing
            </button>
            <button
              type="button"
              onClick={() => setDismissed(true)}
              className={SECONDARY_BUTTON}
            >
              Create new instead
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
