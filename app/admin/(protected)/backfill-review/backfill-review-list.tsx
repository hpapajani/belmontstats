"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import type { PendingAthleteGroup } from "@/lib/db/backfill-review";
import { btn, field } from "@/components/admin/page-template";
import { ConfirmDialog } from "@/components/admin/confirm-dialog";
import { UNDO_MS } from "@/components/admin/undo-toast";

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

/** "Sarah Chen, Mia Ross and Lee Park" / "Sarah Chen, Mia Ross and 3 more": names listed in confirmations. */
function nameList(names: string[], max = 5): string {
  if (names.length <= max) {
    return names.length <= 1 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
  }
  return `${names.slice(0, max).join(", ")} and ${names.length - max} more`;
}

/**
 * Match names list. Two sections:
 *  - "Look fine": a confident match on the current roster; one team at a time, Add all.
 *  - "Need review": decide one name at a time (merge into an existing profile, create, or ignore).
 * The header shows how many names there are and a progress bar that moves as rows clear.
 */
export function BackfillReviewList({ groups }: { groups: DisplayGroup[] }) {
  const looksFine = groups.filter((g) => g.confidence === "looksFine");
  const needsReview = groups.filter((g) => g.confidence === "needsReview");

  // Names the admin just ignored: hidden at once, and only really ignored after the 6-second Undo window.
  const [hiddenKeys, setHiddenKeys] = useState<Set<string>>(new Set());

  // Identical names (across teams/sports) are one real person: one row.
  const mergedNeedsReview = useMemo(() => {
    const map = new Map<string, DisplayGroup[]>();
    for (const g of needsReview) {
      const key = normalizeKey(g.athleteName);
      map.set(key, [...(map.get(key) ?? []), g]);
    }
    return [...map.values()].filter((rowGroups) => !hiddenKeys.has(normalizeKey(rowGroups[0]!.athleteName)));
  }, [needsReview, hiddenKeys]);

  const looksFineByTeam = new Map<string, { sportLabel: string; groups: DisplayGroup[] }>();
  for (const g of looksFine) {
    const entry = looksFineByTeam.get(g.teamId) ?? { sportLabel: g.sportLabel, groups: [] };
    entry.groups.push(g);
    looksFineByTeam.set(g.teamId, entry);
  }

  // Counts for the header and progress bar. `startTotal` remembers the biggest total seen on this
  // page, so the bar fills as names are cleared (the list shrinks after each action).
  const total = looksFine.length + mergedNeedsReview.length;
  const startTotal = useRef(total);
  if (total > startTotal.current) startTotal.current = total;
  const done = startTotal.current - total;

  // Enter shortcut: the list container registers the top row's action here.
  const topRowAction = useRef<() => void>(() => {});

  return (
    <div className="space-y-6">
      <div>
        <p className="t-body font-semibold">
          {total} {total === 1 ? "name" : "names"}: {looksFine.length} look fine, {mergedNeedsReview.length} need review
        </p>
        <div
          role="progressbar"
          aria-label="Names cleared this visit"
          aria-valuemin={0}
          aria-valuemax={startTotal.current}
          aria-valuenow={done}
          className="mt-2 h-2 w-full max-w-md overflow-hidden rounded-chip bg-raise"
        >
          <div className="h-full bg-link transition-[width]" style={{ width: `${(done / Math.max(1, startTotal.current)) * 100}%` }} />
        </div>
        <p className="t-label mt-1">{done} of {startTotal.current} cleared</p>
      </div>

      {looksFineByTeam.size > 0 && (
        <section className="space-y-2 border-t border-line pt-5">
          <h2 className="t-section">Look fine</h2>
          <p className="t-body text-muted">These names clearly match someone on this season&apos;s roster, so each team can be added in one click.</p>
          {[...looksFineByTeam.entries()].map(([teamId, { sportLabel, groups: teamGroups }]) => (
            <LooksFineTeamSection key={teamId} teamId={teamId} sportLabel={sportLabel} groups={teamGroups} />
          ))}
        </section>
      )}

      {mergedNeedsReview.length > 0 && (
        <section className="space-y-2 border-t border-line pt-5">
          <h2 className="t-section">Need review</h2>
          <p className="t-body text-muted">
            These names do not clearly match anyone. Enter the graduation year, then merge into an existing profile, create a new athlete, or ignore the name.
          </p>
          <p className="t-label">
            Keyboard: Tab to the list, then press <kbd className="rounded-chip border border-line bg-raise px-1.5 py-0.5 font-semibold">Enter</kbd> to act on the highlighted top row.
          </p>
          {/* The list itself can take focus. Enter only does something while the list (not a button or box inside it) has focus. */}
          <ul
            tabIndex={0}
            aria-label="Names that need review"
            onKeyDown={(e) => {
              if (e.key === "Enter" && e.target === e.currentTarget && !e.repeat) {
                e.preventDefault();
                topRowAction.current();
              }
            }}
            className="group border-t border-line focus:outline-none"
          >
            {mergedNeedsReview.map((rowGroups, index) => (
              <GroupRow
                key={normalizeKey(rowGroups[0]!.athleteName)}
                groups={rowGroups}
                isTop={index === 0}
                registerEnter={(fn) => {
                  topRowAction.current = fn;
                }}
                onIgnored={(key, restore) => setHiddenKeys((h) => (restore ? new Set([...h].filter((k) => k !== key)) : new Set(h).add(key)))}
              />
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

function LooksFineTeamSection({ teamId, sportLabel, groups }: { teamId: string; sportLabel: string; groups: DisplayGroup[] }) {
  const router = useRouter();
  const [confirmOpen, setConfirmOpen] = useState(false);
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
      if (!response.ok) throw new Error(body.message ?? "Something went wrong");
      const r = body.results as AddAllResult[];
      setResults(r);
      setConfirmOpen(false);
      const failed = r.filter((x) => x.status === "failed").length;
      toast(failed === 0 ? `Added ${r.length} to ${sportLabel}` : `Added ${r.length - failed} of ${r.length} to ${sportLabel}. ${failed} failed and stay on this page.`);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong");
    } finally {
      setPending(false);
    }
  }

  const names = groups.map((g) => g.athleteName);

  return (
    <div className="border-t border-line py-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="t-body font-semibold">
          {sportLabel} ({groups.length} {groups.length === 1 ? "athlete" : "athletes"})
        </p>
        <button type="button" onClick={() => setConfirmOpen(true)} className={`${btn.base} ${btn.secondary}`}>
          Add all
        </button>
      </div>
      <ul className="mt-2">
        {groups.map((group) => {
          const outcome = results?.find((r) => r.athleteName === group.athleteName);
          return (
            <li key={group.athleteName} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-t border-line py-2">
              <span className="t-body">{group.athleteName}</span>
              <span className="t-body text-muted">Class of {group.inferredClassYear}</span>
              {group.existingProfile && <ExistingProfileMerge group={group} />}
              {outcome && (
                <span className={`t-label font-semibold ${outcome.status === "added" ? "text-win" : "text-danger"}`}>
                  {outcome.status === "added" ? "Added" : `Failed: ${outcome.reason}`}
                </span>
              )}
            </li>
          );
        })}
      </ul>
      {error && (
        <p role="alert" className="t-body mt-2 text-danger">
          {error}
        </p>
      )}
      <ConfirmDialog
        open={confirmOpen}
        title={`Add ${groups.length} ${groups.length === 1 ? "athlete" : "athletes"} to ${sportLabel}?`}
        consequence={`${nameList(names)}. Each is added at the graduation year shown, taken from a confident match on the current roster.`}
        confirmLabel="Add all"
        busy={pending}
        onConfirm={() => void confirmAddAll()}
        onCancel={() => setConfirmOpen(false)}
      />
    </div>
  );
}

/** One-click merge for a looks-fine name that already has a profile. Asks first, naming the person. */
function ExistingProfileMerge({ group }: { group: DisplayGroup }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const profile = group.existingProfile;
  if (!profile || profile.classYear === null) return null;

  async function merge() {
    if (!profile) return;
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
      if (!response.ok) throw new Error(body.message ?? "Something went wrong");
      setOpen(false);
      toast(`Merged ${group.athleteName} into the existing profile`);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong");
    } finally {
      setPending(false);
    }
  }

  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <span className="t-label">Has a profile (Class of {profile.classYear})</span>
      <button type="button" onClick={() => setOpen(true)} className={`${btn.base} ${btn.quiet}`}>
        Merge into profile
      </button>
      {error && <span className="t-label text-danger">{error}</span>}
      <ConfirmDialog
        open={open}
        title={`Merge ${group.athleteName} into the existing profile?`}
        consequence={`The ${group.resultCount} ${group.resultCount === 1 ? "result" : "results"} from ${group.sportLabel} will be added to ${group.athleteName} (Class of ${profile.classYear}) instead of creating a new athlete.`}
        confirmLabel="Merge"
        busy={pending}
        onConfirm={() => void merge()}
        onCancel={() => setOpen(false)}
      />
    </span>
  );
}

interface SearchMatch {
  athleteId: string;
  firstName: string;
  lastName: string;
  grade: number | null;
}

interface TeamOutcome {
  sportLabel: string;
  ok: boolean;
  reason?: string;
}

/**
 * One "needs review" name. Typing a grad year looks for an existing athlete (same person on another
 * team) and defaults to merging into the profile with that year. Names that appear on several teams
 * are one row and are resolved onto ONE athlete, team by team; if one team fails the others still go
 * through and the failure is listed.
 */
function GroupRow({
  groups,
  isTop,
  registerEnter,
  onIgnored,
}: {
  groups: DisplayGroup[];
  isTop: boolean;
  registerEnter: (fn: () => void) => void;
  onIgnored: (key: string, restore: boolean) => void;
}) {
  const group = groups[0]!;
  const key = normalizeKey(group.athleteName);
  const router = useRouter();
  const candidates = [...new Map(groups.flatMap((g) => g.existingProfiles).map((p) => [p.athleteId, p] as const)).values()];
  // Sole candidate: prefill its year so merging is one step.
  const [classYear, setClassYear] = useState(candidates.length === 1 && candidates[0]!.classYear !== null ? String(candidates[0]!.classYear) : "");
  const [error, setError] = useState<string | null>(null);
  const [outcomes, setOutcomes] = useState<TeamOutcome[] | null>(null);
  const [pending, setPending] = useState<"create" | "ignore" | null>(null);
  const [match, setMatch] = useState<SearchMatch | null>(null);
  const [dismissed, setDismissed] = useState(false);
  const [confirmMerge, setConfirmMerge] = useState(false);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  function scheduleSearch(next: string) {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    setDismissed(false);
    debounceRef.current = setTimeout(async () => {
      if (next.trim().length === 0) {
        setMatch(null);
        return;
      }
      try {
        const response = await fetch(`/api/admin/rosters/search?${new URLSearchParams({ name: group.athleteName, classYear: next })}`);
        const body = await response.json();
        setMatch(body.match ?? null);
      } catch {
        setMatch(null);
      }
    }, 400);
  }

  const profile = candidates.find((c) => c.classYear !== null && c.classYear === Number(classYear)) ?? null;
  const [separate, setSeparate] = useState(false);
  const mergeByDefault = !!profile && !separate;

  /** Creates/merges the athlete on every team, continuing past a failure and recording each team's result. */
  async function resolveCreate(reuseAthleteId?: string) {
    setError(null);
    setOutcomes(null);
    setPending("create");
    const reuse = reuseAthleteId ?? (mergeByDefault ? profile!.athleteId : null);
    let sharedId: string | null = reuse;
    const results: TeamOutcome[] = [];
    for (const g of groups) {
      try {
        const response = await fetch("/api/admin/backfill-review/resolve", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ teamId: g.teamId, athleteName: g.athleteName, action: "create", classYear: Number(classYear), reuseAthleteId: sharedId }),
        });
        const body = await response.json();
        if (!response.ok) throw new Error(body.message ?? "Something went wrong");
        sharedId = body.athleteId ?? sharedId;
        results.push({ sportLabel: g.sportLabel, ok: true });
      } catch (err) {
        results.push({ sportLabel: g.sportLabel, ok: false, reason: err instanceof Error ? err.message : "Something went wrong" });
      }
    }
    setPending(null);
    setConfirmMerge(false);
    const failed = results.filter((r) => !r.ok);
    if (failed.length === 0) {
      toast(`${mergeByDefault || reuseAthleteId ? "Merged" : "Created"} ${group.athleteName} and attached ${groups.length === 1 ? "their results" : `results on ${groups.length} teams`}`);
    } else {
      // Teams that worked disappear after the refresh; the failed ones stay in this row.
      setOutcomes(results);
    }
    router.refresh();
  }

  /**
   * Ignore: hide the row now, show a 6-second Undo toast, and only then really ignore it on the server.
   * If the page is closed during those 6 seconds the name simply stays in the list (safe).
   */
  function ignore() {
    setPending("ignore");
    let undone = false;
    onIgnored(key, false);
    toast(`Ignored ${group.athleteName}`, {
      duration: UNDO_MS,
      action: {
        label: "Undo",
        onClick: () => {
          undone = true;
          onIgnored(key, true);
          setPending(null);
        },
      },
    });
    setTimeout(async () => {
      if (undone) return;
      const failures: string[] = [];
      for (const g of groups) {
        try {
          const response = await fetch("/api/admin/backfill-review/resolve", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ teamId: g.teamId, athleteName: g.athleteName, action: "ignore" }),
          });
          if (!response.ok) failures.push(g.sportLabel);
        } catch {
          failures.push(g.sportLabel);
        }
      }
      if (failures.length > 0) {
        toast.error(`Could not ignore ${group.athleteName} for ${failures.join(", ")}`);
        onIgnored(key, true);
      }
      setPending(null);
      router.refresh();
    }, UNDO_MS);
  }

  /** What the Enter shortcut does for the top row: merge asks first, create goes straight through. */
  function primary() {
    if (pending !== null || classYear.trim() === "") return;
    if (mergeByDefault) setConfirmMerge(true);
    else void resolveCreate();
  }
  const primaryRef = useRef(primary);
  primaryRef.current = primary;
  useEffect(() => {
    if (isTop) registerEnter(() => primaryRef.current());
  }, [isTop, registerEnter]);

  const mergeNames = `${group.athleteName} (Class of ${classYear})`;

  return (
    <li className={`flex flex-wrap items-start justify-between gap-3 border-b border-line py-3 ${isTop ? "group-focus:bg-raise group-focus:outline group-focus:outline-2 group-focus:outline-link" : ""}`}>
      <div className="min-w-0 flex-1 basis-60">
        <p className="t-body font-semibold">{group.athleteName}</p>
        {groups.map((g) => (
          <p key={g.teamId} className="t-label">
            {g.sportLabel}: {g.resultCount} {g.resultCount === 1 ? "result" : "results"} ({g.eventNames.join(", ")})
          </p>
        ))}
        {candidates.length > 0 && (
          <p className="t-label mt-1 text-warning">
            Existing {candidates.length > 1 ? "profiles" : "profile"}: {candidates.map((c) => (c.classYear !== null ? `Class of ${c.classYear}` : "no class")).join(", ")}
            {profile ? (separate ? ". " : ". Will merge into the selected year. ") : ". None match this year, so a new one will be created. "}
            {profile && (
              <button type="button" onClick={() => setSeparate((s) => !s)} className="underline">
                {separate ? "Merge instead" : "Create separate instead"}
              </button>
            )}
          </p>
        )}
        {error && <p className="t-body text-danger">{error}</p>}
        {outcomes && (
          <ul aria-label="Result for each team" className="t-label mt-1">
            {outcomes.map((o) => (
              <li key={o.sportLabel} className={o.ok ? "text-win" : "text-danger"}>
                {o.sportLabel}: {o.ok ? "attached" : `failed, ${o.reason}`}
              </li>
            ))}
          </ul>
        )}
      </div>
      <div className="flex flex-wrap items-end gap-2">
        <label className="t-label flex flex-col gap-1">
          Grad. year
          <input
            type="number"
            inputMode="numeric"
            value={classYear}
            onChange={(e) => {
              setClassYear(e.target.value);
              scheduleSearch(e.target.value);
            }}
            onKeyDown={(e) => {
              // Enter inside this box acts on THIS row only.
              if (e.key === "Enter" && !e.nativeEvent.isComposing) {
                e.preventDefault();
                primary();
              }
            }}
            className={`${field} w-28`}
          />
        </label>
        <button
          type="button"
          onClick={primary}
          disabled={pending !== null || classYear.trim() === ""}
          className={`${btn.base} ${btn.primary}`}
        >
          {pending === "create" ? (mergeByDefault ? "Merging…" : "Creating…") : mergeByDefault ? "Merge and attach" : "Create and attach"}
        </button>
        <button type="button" onClick={ignore} disabled={pending !== null} className={`${btn.base} ${btn.secondary}`}>
          Ignore
        </button>
      </div>

      {match && !dismissed && (
        <div className="flex w-full flex-wrap items-center justify-between gap-3 border-l-4 border-warning bg-warning-bg px-4 py-3">
          <p className="t-body">
            Already in the system: <span className="font-semibold">{match.firstName} {match.lastName}</span>
          </p>
          <div className="flex gap-2">
            <button type="button" onClick={() => void resolveCreate(match.athleteId)} disabled={pending !== null} className={`${btn.base} ${btn.secondary}`}>
              Use existing
            </button>
            <button type="button" onClick={() => setDismissed(true)} className={`${btn.base} ${btn.secondary}`}>
              Create new instead
            </button>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={confirmMerge}
        title={`Merge ${mergeNames} into the existing profile?`}
        consequence={`${groups.map((g) => `${g.resultCount} ${g.resultCount === 1 ? "result" : "results"} from ${g.sportLabel}`).join(", ")} will be attached to the existing athlete instead of creating a new one.`}
        confirmLabel="Merge"
        busy={pending === "create"}
        onConfirm={() => void resolveCreate()}
        onCancel={() => setConfirmMerge(false)}
      />
    </li>
  );
}
