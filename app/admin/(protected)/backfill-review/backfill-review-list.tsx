"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { PendingAthleteGroup } from "@/lib/db/backfill-review";

const INPUT =
  "min-h-9 w-16 rounded-lg border border-gray-200 bg-gray-50 px-2 text-sm outline-none focus:border-maroon";
const PRIMARY_BUTTON =
  "font-display min-h-9 rounded-lg bg-navy px-4 text-xs font-semibold tracking-widest text-white uppercase hover:bg-navy-light disabled:opacity-50";
const SECONDARY_BUTTON =
  "font-display min-h-9 rounded-lg border border-gray-200 px-4 text-xs font-semibold tracking-widest text-maroon uppercase hover:bg-gray-50 disabled:opacity-50";

function normalizeKey(name: string): string {
  return name.trim().toLowerCase().replace(/\s+/g, " ");
}

export interface DisplayGroup extends PendingAthleteGroup {
  sportLabel: string;
}

interface AddAllResult {
  athleteName: string;
  status: "added" | "failed";
  athleteId?: string;
  reason?: string;
}

/**
 * 003-v3-roadmap/admin-panel-ux User Story 5 (contracts/backfill-add-all.md):
 * split into "Looks Fine" (confident current-roster name match, event
 * consistency) and "Needs Review" (unchanged one-at-a-time flow). "Looks
 * Fine" groups by team since Add All (`{teamId}`) is scoped per team.
 */
export function BackfillReviewList({ groups }: { groups: DisplayGroup[] }) {
  const looksFine = groups.filter((g) => g.confidence === "looksFine");
  const needsReview = groups.filter((g) => g.confidence === "needsReview");

  // Identical names (across teams/sports) are one real person: one row,
  // resolved together onto a single athlete. Order = first appearance
  // (list is already sorted existing-profile first).
  const mergedMap = new Map<string, DisplayGroup[]>();
  for (const g of needsReview) {
    const key = normalizeKey(g.athleteName);
    mergedMap.set(key, [...(mergedMap.get(key) ?? []), g]);
  }
  const mergedNeedsReview = [...mergedMap.values()];

  const looksFineByTeam = new Map<
    string,
    { sportLabel: string; groups: DisplayGroup[] }
  >();
  for (const g of looksFine) {
    const entry = looksFineByTeam.get(g.teamId) ?? {
      sportLabel: g.sportLabel,
      groups: [],
    };
    entry.groups.push(g);
    looksFineByTeam.set(g.teamId, entry);
  }

  return (
    <div className="space-y-8">
      {looksFineByTeam.size > 0 && (
        <section className="space-y-4">
          <h2 className="font-display text-base font-semibold tracking-wider text-navy uppercase">
            Looks Fine
          </h2>
          {[...looksFineByTeam.entries()].map(
            ([teamId, { sportLabel, groups: teamGroups }]) => (
              <LooksFineTeamSection
                key={teamId}
                teamId={teamId}
                sportLabel={sportLabel}
                groups={teamGroups}
              />
            ),
          )}
        </section>
      )}

      {needsReview.length > 0 && (
        <section className="space-y-4">
          <h2 className="font-display text-base font-semibold tracking-wider text-navy uppercase">
            Needs Review
          </h2>
          <ul className="space-y-3">
            <li className="list-none text-xs text-gray-500">
              Press{" "}
              <kbd className="rounded border border-gray-200 bg-gray-50 px-1.5 py-0.5 font-sans text-[11px] font-semibold text-gray-600">
                Enter
              </kbd>{" "}
              to create or merge the top athlete. Identical names across teams
              are merged into one row.
            </li>
            {mergedNeedsReview.map((rowGroups, index) => (
              <GroupRow
                key={normalizeKey(rowGroups[0]!.athleteName)}
                groups={rowGroups}
                active={index === 0}
              />
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

function LooksFineTeamSection({
  teamId,
  sportLabel,
  groups,
}: {
  teamId: string;
  sportLabel: string;
  groups: DisplayGroup[];
}) {
  const router = useRouter();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [results, setResults] = useState<AddAllResult[] | null>(null);

  async function confirmAddAll() {
    setPending(true);
    setError(null);
    try {
      const response = await fetch("/api/admin/backfill-review/add-all", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ teamId }),
      });
      const body = await response.json();
      if (!response.ok) {
        throw new Error(body.message ?? "Something went wrong");
      }
      setResults(body.results);
      dialogRef.current?.close();
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong");
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="rounded-2xl border border-gray-100 bg-white p-4 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="font-semibold text-navy">
          {sportLabel} ({groups.length} athlete{groups.length === 1 ? "" : "s"})
        </p>
        <button
          type="button"
          onClick={() => dialogRef.current?.showModal()}
          className={PRIMARY_BUTTON}
        >
          Add All
        </button>
      </div>
      <ul className="mt-3 divide-y divide-gray-100">
        {groups.map((group) => {
          const outcome = results?.find(
            (r) => r.athleteName === group.athleteName,
          );
          return (
            <li
              key={group.athleteName}
              className="flex items-center justify-between gap-3 py-2 text-sm"
            >
              <span className="text-gray-700">{group.athleteName}</span>
              <ExistingProfileAlert group={group} />
              <span className="text-gray-500">
                Class of {group.inferredClassYear}
              </span>
              {outcome &&
                (outcome.status === "added" ? (
                  <span className="font-display text-xs font-semibold tracking-wide text-green-700 uppercase">
                    Added
                  </span>
                ) : (
                  <span className="font-display text-xs font-semibold tracking-wide text-maroon uppercase">
                    Failed: {outcome.reason}
                  </span>
                ))}
            </li>
          );
        })}
      </ul>

      <dialog
        ref={dialogRef}
        onClose={() => setError(null)}
        className="m-auto w-full max-w-sm rounded-2xl border border-gray-100 p-6 shadow-xl backdrop:bg-black/40"
      >
        <h2 className="font-display text-lg font-semibold tracking-wide text-navy uppercase">
          Add {groups.length} athlete{groups.length === 1 ? "" : "s"}?
        </h2>
        <p className="mt-3 text-sm text-gray-600">
          Each athlete is added at the graduation year shown above, inferred
          from a confident match on the current roster.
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
            onClick={confirmAddAll}
            disabled={pending}
            className="font-display min-h-11 rounded-lg bg-maroon px-6 text-xs font-semibold tracking-widest text-white uppercase shadow-md transition hover:bg-maroon-light disabled:opacity-50"
          >
            {pending ? "Adding..." : "Add All"}
          </button>
        </div>
      </dialog>
    </div>
  );
}

/**
 * Subtle inline notice that this pending name already has an athlete
 * profile, with a one-click merge: resolves the pending results straight
 * onto that profile (reuseAthleteId) instead of creating a duplicate.
 */
function ExistingProfileAlert({ group }: { group: DisplayGroup }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [merged, setMerged] = useState(false);
  const profile = group.existingProfile;
  if (!profile) return null;

  if (merged) {
    return (
      <span className="text-xs font-semibold text-green-700">
        Merged into profile
      </span>
    );
  }

  async function merge() {
    if (!profile || profile.classYear === null) return;
    setPending(true);
    setError(null);
    try {
      const response = await fetch("/api/admin/backfill-review/resolve", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          teamId: group.teamId,
          athleteName: group.athleteName,
          action: "create",
          classYear: profile.classYear,
          reuseAthleteId: profile.athleteId,
        }),
      });
      const body = await response.json();
      if (!response.ok) {
        throw new Error(body.message ?? "Something went wrong");
      }
      setMerged(true);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong");
    } finally {
      setPending(false);
    }
  }

  return (
    <span className="inline-flex flex-wrap items-center gap-2 rounded-full border border-amber-200 bg-amber-50/60 py-0.5 pr-1 pl-2.5 text-xs text-amber-800">
      <span>
        Existing profile
        {profile.classYear !== null ? ` · Class of ${profile.classYear}` : ""}
      </span>
      {profile.classYear !== null && (
        <button
          type="button"
          onClick={merge}
          disabled={pending}
          className="font-display rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-semibold tracking-wider text-amber-900 uppercase hover:bg-amber-200 disabled:opacity-50"
        >
          {pending ? "Merging..." : "Merge into profile"}
        </button>
      )}
      {error && <span className="text-red-600">{error}</span>}
    </span>
  );
}

interface SearchMatch {
  athleteId: string;
  firstName: string;
  lastName: string;
  grade: number | null;
}

/**
 * Same search/reuse pattern as `add-roster-entry-form.tsx` — a duplicate
 * Athlete (one per sport for the same real person) was found live
 * 2026-09-22, traced to this flow always creating fresh instead of
 * checking for an existing match first. Debounced search on classYear
 * entry; a match shows a suggestion card requiring an explicit human
 * choice, same safety bar as the manual roster-add form.
 */
function GroupRow({
  groups,
  active,
}: {
  groups: DisplayGroup[];
  active: boolean;
}) {
  const group = groups[0]!;
  const router = useRouter();
  // Unique same-name profiles across every merged team; the one whose
  // classYear equals the selected grad year is the merge target.
  const candidates = [
    ...new Map(
      groups
        .flatMap((g) => g.existingProfiles)
        .map((p) => [p.athleteId, p] as const),
    ).values(),
  ];
  // Sole candidate → prefill its year so Enter merges immediately.
  const [classYear, setClassYear] = useState(
    candidates.length === 1 && candidates[0]!.classYear !== null
      ? String(candidates[0]!.classYear)
      : "",
  );
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<"create" | "ignore" | null>(null);
  const [resolved, setResolved] = useState(false);
  const [match, setMatch] = useState<SearchMatch | null>(null);
  const [dismissed, setDismissed] = useState(false);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  function scheduleSearch(nextClassYear: string) {
    if (debounceRef.current) {
      clearTimeout(debounceRef.current);
    }
    setDismissed(false);
    debounceRef.current = setTimeout(async () => {
      if (nextClassYear.trim().length === 0) {
        setMatch(null);
        return;
      }
      const params = new URLSearchParams({
        name: group.athleteName,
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

  // Default: merge into the existing profile. "Create separate" opts out.
  const profile =
    candidates.find(
      (c) => c.classYear !== null && c.classYear === Number(classYear),
    ) ?? null;
  const [separate, setSeparate] = useState(false);
  const mergeByDefault = !!profile && !separate;

  async function resolve(action: "create" | "ignore", reuseAthleteId?: string) {
    setError(null);
    setPending(action);
    if (action === "create" && mergeByDefault && !reuseAthleteId) {
      reuseAthleteId = profile!.athleteId;
    }
    try {
      // One athlete across every team with this name: the first call creates
      // (or reuses) the profile, the rest reuse the id it returned.
      let sharedId: string | null = reuseAthleteId ?? null;
      for (const g of groups) {
        const response = await fetch("/api/admin/backfill-review/resolve", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            teamId: g.teamId,
            athleteName: g.athleteName,
            action,
            ...(action === "create" && {
              classYear: Number(classYear),
              reuseAthleteId: sharedId,
            }),
          }),
        });
        const body = await response.json();
        if (!response.ok) {
          throw new Error(body.message ?? "Something went wrong");
        }
        if (action === "create") sharedId = body.athleteId ?? sharedId;
      }
      setResolved(true);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong");
    } finally {
      setPending(null);
    }
  }

  // Enter = create/merge the top row. Typing in a row's grad-year input + Enter
  // acts on that row; the global listener handles the top row otherwise.
  // Ignored when a button/link/dialog has focus (Enter already activates it).
  const spaceHandler = useRef<() => void>(() => {});
  spaceHandler.current = () => {
    if (resolved || pending !== null) return;
    if (classYear.trim() === "") return;
    void resolve("create");
  };
  useEffect(() => {
    if (!active) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key !== "Enter" || e.repeat) return;
      if (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
      const el = e.target as HTMLElement | null;
      if (
        el?.closest(
          "input, textarea, select, button, a, dialog, [contenteditable]",
        )
      ) {
        return;
      }
      e.preventDefault();
      spaceHandler.current();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [active]);

  if (resolved) {
    return null; // router.refresh() re-fetches the real list momentarily; hide immediately for snappy feedback
  }

  return (
    <li className="flex flex-wrap items-start justify-between gap-3 rounded-2xl border border-gray-100 bg-white p-4 shadow-sm">
      <div className="flex w-full flex-nowrap items-center justify-between gap-3">
        <div className="min-w-0 flex-1">
          <p className="truncate font-semibold text-navy">{group.athleteName}</p>
          {groups.map((g) => (
            <p key={g.teamId} className="text-sm text-gray-500">
              {g.sportLabel}: {g.resultCount} result
              {g.resultCount === 1 ? "" : "s"} ({g.eventNames.join(", ")})
            </p>
          ))}
          {candidates.length > 0 && (
            <p className="mt-1 text-xs text-amber-800">
              Existing profile
              {candidates.length > 1 ? "s" : ""}:{" "}
              {candidates
                .map((c) =>
                  c.classYear !== null ? `Class of ${c.classYear}` : "no class",
                )
                .join(", ")}
              {profile
                ? separate
                  ? ". "
                  : " — will merge into the selected year. "
                : " — no profile matches this grad year; a new one will be created. "}
              {profile && (
                <button
                  type="button"
                  onClick={() => setSeparate((s) => !s)}
                  className="underline hover:text-amber-950"
                >
                  {separate ? "Merge instead" : "Create separate instead"}
                </button>
              )}
            </p>
          )}
          {error && <p className="text-sm text-red-600">{error}</p>}
        </div>
        <div className="flex shrink-0 flex-nowrap items-center gap-2">
          {(
            <label className="flex items-center gap-1 text-xs font-semibold text-gray-600">
              Grad. year
              <input
                type="number"
                value={classYear}
                onChange={(e) => {
                  setClassYear(e.target.value);
                  scheduleSearch(e.target.value);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.nativeEvent.isComposing) {
                    e.preventDefault();
                    spaceHandler.current();
                  }
                }}
                required
                className={INPUT}
              />
            </label>
          )}
          <button
            type="button"
            onClick={() => resolve("create")}
            disabled={pending !== null}
            className={PRIMARY_BUTTON}
          >
            {pending === "create"
              ? mergeByDefault
                ? "Merging..."
                : "Creating..."
              : mergeByDefault
                ? "Merge & attach"
                : "Create & attach"}
          </button>
          <button
            type="button"
            onClick={() => resolve("ignore")}
            disabled={pending !== null}
            className={SECONDARY_BUTTON}
          >
            {pending === "ignore" ? "Ignoring..." : "Ignore"}
          </button>
        </div>
      </div>

      {match && !dismissed && (
        <div className="flex w-full flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 p-3">
          <p className="text-sm text-gray-700">
            Found an existing athlete:{" "}
            <span className="font-semibold text-navy">
              {match.firstName} {match.lastName}
            </span>
          </p>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => resolve("create", match.athleteId)}
              disabled={pending !== null}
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
    </li>
  );
}
