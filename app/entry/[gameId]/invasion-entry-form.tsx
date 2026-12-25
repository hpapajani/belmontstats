"use client";

import { useState, useEffect, useId } from "react";
import type { EntryPageAthlete } from "@/lib/db/entry-page-data";
import {
  ShotChart,
  type ShotMarker,
  deriveShooterStats,
} from "./shot-chart";
import {
  ChevronDown,
  ChevronUp,
  Check,
  Shield,
  HelpCircle,
  AlertTriangle,
  Crosshair,
  Flame,
} from "lucide-react";

export interface InvasionEntryFormProps {
  gameId: string;
  sport: string;
  roster: EntryPageAthlete[];
  pin: string;
  contributorName: string;
  onContributorNameChange: (name: string) => void;
  onSubmitStats: (stats: { athleteId: string; statFields: unknown }[]) => Promise<void>;
  submitting: boolean;
  error: string | null;
}

export interface AthleteInvasionState {
  isGoalkeeper: boolean;
  saves: number;
  goalsAllowed: number;
  assists: number;
  foulsCommitted: number;
  foulsDrawn: number;
  yellowCards: number;
  redCards: number;
  // Ice Hockey fields
  penaltyMinutes: number;
  infractions: string[];
}

export interface UnattributedInvasionState {
  assists: number;
  saves: number;
  goalsAllowed: number;
  foulsCommitted: number;
  yellowCards: number;
  redCards: number;
  penaltyMinutes: number;
}

export const HOCKEY_INFRACTIONS = [
  "Tripping",
  "Slashing",
  "Roughing",
  "High-Sticking",
  "Hooking",
  "Cross-Checking",
  "Boarding",
  "Interference",
  "Misconduct",
  "Other",
] as const;

const DRAFT_KEY_PREFIX = "varsity_entry_draft_";

function initialAthleteState(): AthleteInvasionState {
  return {
    isGoalkeeper: false,
    saves: 0,
    goalsAllowed: 0,
    assists: 0,
    foulsCommitted: 0,
    foulsDrawn: 0,
    yellowCards: 0,
    redCards: 0,
    penaltyMinutes: 0,
    infractions: [],
  };
}

function initialUnattributedState(): UnattributedInvasionState {
  return {
    assists: 0,
    saves: 0,
    goalsAllowed: 0,
    foulsCommitted: 0,
    yellowCards: 0,
    redCards: 0,
    penaltyMinutes: 0,
  };
}

export function InvasionEntryForm({
  gameId,
  sport,
  roster,
  contributorName,
  onContributorNameChange,
  onSubmitStats,
  submitting,
  error,
}: InvasionEntryFormProps) {
  const isIceHockey = sport === "ice_hockey";
  const [activeTab, setActiveTab] = useState<"numeric" | "shotChart">("numeric");
  const [expandedAthletes, setExpandedAthletes] = useState<Record<string, boolean>>({});
  const [athleteStates, setAthleteStates] = useState<Record<string, AthleteInvasionState>>({});
  const [unattributed, setUnattributed] = useState<UnattributedInvasionState>(initialUnattributedState());
  const [markers, setMarkers] = useState<ShotMarker[]>([]);
  const [activeShooterId, setActiveShooterId] = useState<string | null>(null);
  const [draftRestored, setDraftRestored] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);

  // Restore draft from localStorage on mount
  useEffect(() => {
    try {
      const raw = localStorage.getItem(`${DRAFT_KEY_PREFIX}${gameId}`);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed.athleteStates) setAthleteStates(parsed.athleteStates);
        if (parsed.unattributed) setUnattributed(parsed.unattributed);
        if (parsed.markers && Array.isArray(parsed.markers)) setMarkers(parsed.markers);
        if (parsed.contributorName) {
          onContributorNameChange(parsed.contributorName);
        }
        setDraftRestored(true);
      }
    } catch {
      // Local storage unreadable or disabled
    }
  }, [gameId, onContributorNameChange]);

  // Persist draft on changes
  useEffect(() => {
    try {
      const draft = {
        athleteStates,
        unattributed,
        markers,
        contributorName,
        savedAt: Date.now(),
      };
      localStorage.setItem(`${DRAFT_KEY_PREFIX}${gameId}`, JSON.stringify(draft));
    } catch {
      // Local storage unwriteable
    }
  }, [athleteStates, unattributed, markers, contributorName, gameId]);

  function clearDraft() {
    if (window.confirm("Are you sure you want to discard your saved draft and start over?")) {
      try {
        localStorage.removeItem(`${DRAFT_KEY_PREFIX}${gameId}`);
      } catch {}
      setAthleteStates({});
      setUnattributed(initialUnattributedState());
      setMarkers([]);
      setDraftRestored(false);
    }
  }

  // Derive shooting stats from shot markers
  const shootingStatsByAthlete = deriveShooterStats(markers);

  function getAthleteShooting(athleteId: string) {
    return shootingStatsByAthlete[athleteId] ?? { goals: 0, shots: 0, shotsOnGoal: 0 };
  }

  function getAthleteState(athleteId: string): AthleteInvasionState {
    return athleteStates[athleteId] ?? initialAthleteState();
  }

  function updateAthlete(athleteId: string, updates: Partial<AthleteInvasionState>) {
    setAthleteStates((prev) => ({
      ...prev,
      [athleteId]: {
        ...(prev[athleteId] ?? initialAthleteState()),
        ...updates,
      },
    }));
  }

  function toggleExpanded(athleteId: string) {
    setExpandedAthletes((prev) => ({
      ...prev,
      [athleteId]: !prev[athleteId],
    }));
  }

  function expandAll() {
    const next: Record<string, boolean> = { unattributed: true };
    for (const a of roster) next[a.id] = true;
    setExpandedAthletes(next);
  }

  function collapseAll() {
    setExpandedAthletes({});
  }

  function handleJumpToShotChart(athleteId: string) {
    setActiveShooterId(athleteId);
    setActiveTab("shotChart");
  }

  function isAthleteDone(athleteId: string): boolean {
    const state = getAthleteState(athleteId);
    const shooting = getAthleteShooting(athleteId);
    return (
      shooting.shots > 0 ||
      state.assists > 0 ||
      state.saves > 0 ||
      state.goalsAllowed > 0 ||
      state.foulsCommitted > 0 ||
      state.foulsDrawn > 0 ||
      state.yellowCards > 0 ||
      state.redCards > 0 ||
      state.penaltyMinutes > 0 ||
      state.infractions.length > 0
    );
  }

  // Compute live team totals
  const totalGoals = Object.values(shootingStatsByAthlete).reduce((sum, s) => sum + s.goals, 0);
  const totalShots = Object.values(shootingStatsByAthlete).reduce((sum, s) => sum + s.shots, 0);
  const totalSOG = Object.values(shootingStatsByAthlete).reduce((sum, s) => sum + s.shotsOnGoal, 0);

  const totalAssists =
    Object.values(athleteStates).reduce((sum, s) => sum + (s.assists || 0), 0) +
    (unattributed.assists || 0);

  const totalSaves =
    Object.values(athleteStates).reduce((sum, s) => sum + (s.saves || 0), 0) +
    (unattributed.saves || 0);

  const totalFouls =
    Object.values(athleteStates).reduce((sum, s) => sum + (s.foulsCommitted || 0), 0) +
    (unattributed.foulsCommitted || 0);

  const totalPIM =
    Object.values(athleteStates).reduce((sum, s) => sum + (s.penaltyMinutes || 0), 0) +
    (unattributed.penaltyMinutes || 0);

  const recordedCount = roster.filter((a) => isAthleteDone(a.id)).length;
  const progressPct = roster.length > 0 ? Math.round((recordedCount / roster.length) * 100) : 0;

  async function handleFinalSubmit(e: React.FormEvent) {
    e.preventDefault();
    setValidationError(null);

    if (!contributorName.trim()) {
      setValidationError("Please enter your name or initials before submitting.");
      return;
    }

    // Build standard stats payload conforming to backend schema
    // In invasion sports, backend schema supports: { goals, assists, shots, saves }
    const submissionStats: { athleteId: string; statFields: unknown }[] = [];

    for (const a of roster) {
      const state = getAthleteState(a.id);
      const shooting = getAthleteShooting(a.id);

      const goals = shooting.goals;
      const shots = shooting.shots;
      const assists = state.assists || 0;
      const saves = state.saves || 0;

      // Only submit athletes with at least one recorded event
      if (goals > 0 || shots > 0 || assists > 0 || saves > 0 || isAthleteDone(a.id)) {
        submissionStats.push({
          athleteId: a.id,
          statFields: {
            goals,
            assists,
            shots,
            saves,
          },
        });
      }
    }

    if (submissionStats.length === 0) {
      setValidationError("Please enter at least one statistic or shot marker before submitting.");
      return;
    }

    await onSubmitStats(submissionStats);

    // On success, draft will be cleared
    try {
      localStorage.removeItem(`${DRAFT_KEY_PREFIX}${gameId}`);
    } catch {}
  }

  return (
    <div className="space-y-4 lg:flex lg:min-h-0 lg:flex-1 lg:flex-col lg:gap-3 lg:space-y-0">
      {/* Desktop (lg: = 1024px and wider): this form is a column that fills the rest of the
          screen. The name box, team tally, and Submit button keep their natural height; only the
          athlete list in the middle (flex-1 + overflow-y-auto) scrolls, so the page itself never does.
          On phones the lg: classes do nothing and everything stacks and scrolls as before. */}
      {/* Draft Restored Banner */}
      {draftRestored && (
        <div className="flex items-center justify-between rounded-xl border border-blue-200 bg-blue-50 px-4 py-2 text-xs text-blue-800">
          <div className="flex items-center gap-2">
            <Check className="h-4 w-4 text-blue-600" />
            <span>Draft restored from local autosave.</span>
          </div>
          <button
            type="button"
            onClick={clearDraft}
            className="font-medium text-blue-600 hover:text-blue-800 hover:underline"
          >
            Clear Draft
          </button>
        </div>
      )}

      {/* Contributor Name Input (desktop: label and box on one row to save height) */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs lg:flex lg:items-center lg:gap-3 lg:py-2.5">
        <label htmlFor="contributorNameInput" className="block text-xs font-semibold text-slate-700 lg:shrink-0">
          Your Name or Initials <span className="text-red-500">*</span>
        </label>
        <input
          id="contributorNameInput"
          type="text"
          value={contributorName}
          onChange={(e) => onContributorNameChange(e.target.value)}
          placeholder="e.g. Coach Smith, Scorekeeper JD"
          required
          className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-navy lg:mt-0 lg:py-1.5 outline-none focus:border-maroon focus:bg-white focus:ring-1 focus:ring-maroon"
        />
      </div>

      {/* Sticky Team Auto-Tally Summary Strip & Progress */}
      <div className="sticky top-2 z-20 rounded-2xl border border-slate-200 bg-white/95 p-4 shadow-md backdrop-blur-md lg:px-4 lg:py-3">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
          <div className="flex items-center gap-2">
            <Flame className="h-4 w-4 text-maroon" />
            <span className="font-display text-xs font-bold tracking-wider text-navy uppercase">
              Live Team Auto-Tally
            </span>
          </div>
          <div className="flex items-center gap-2 text-xs font-medium text-slate-600">
            <span>
              {recordedCount} / {roster.length} athletes recorded
            </span>
            <div className="h-2 w-20 overflow-hidden rounded-full bg-slate-100">
              <div
                className="h-full bg-emerald-500 transition-[width] duration-300"
                style={{ width: `${progressPct}%` }}
              />
            </div>
          </div>
        </div>

        {/* Live metric chips */}
        <div className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-6 text-center">
          <div className="rounded-lg bg-slate-50 px-2 py-1.5 border border-slate-100">
            <div className="text-[10px] font-semibold text-slate-500 uppercase">Goals</div>
            <div className="font-display text-lg font-bold text-emerald-600">{totalGoals}</div>
          </div>
          <div className="rounded-lg bg-slate-50 px-2 py-1.5 border border-slate-100">
            <div className="text-[10px] font-semibold text-slate-500 uppercase">Shots (SOG)</div>
            <div className="font-display text-lg font-bold text-navy">
              {totalShots} <span className="text-xs font-normal text-slate-400">({totalSOG})</span>
            </div>
          </div>
          <div className="rounded-lg bg-slate-50 px-2 py-1.5 border border-slate-100">
            <div className="text-[10px] font-semibold text-slate-500 uppercase">Assists</div>
            <div className="font-display text-lg font-bold text-navy">{totalAssists}</div>
          </div>
          <div className="rounded-lg bg-slate-50 px-2 py-1.5 border border-slate-100">
            <div className="text-[10px] font-semibold text-slate-500 uppercase">Saves</div>
            <div className="font-display text-lg font-bold text-blue-600">{totalSaves}</div>
          </div>
          {isIceHockey ? (
            <div className="rounded-lg bg-slate-50 px-2 py-1.5 border border-slate-100">
              <div className="text-[10px] font-semibold text-slate-500 uppercase">PIM</div>
              <div className="font-display text-lg font-bold text-amber-600">{totalPIM}m</div>
            </div>
          ) : (
            <div className="rounded-lg bg-slate-50 px-2 py-1.5 border border-slate-100">
              <div className="text-[10px] font-semibold text-slate-500 uppercase">Fouls</div>
              <div className="font-display text-lg font-bold text-amber-600">{totalFouls}</div>
            </div>
          )}
          <div className="rounded-lg bg-slate-50 px-2 py-1.5 border border-slate-100">
            <div className="text-[10px] font-semibold text-slate-500 uppercase">Markers</div>
            <div className="font-display text-lg font-bold text-maroon">{markers.length}</div>
          </div>
        </div>
      </div>

      {/* Dual Tab Navigation */}
      <div className="flex border-b border-slate-200">
        <button
          type="button"
          onClick={() => setActiveTab("numeric")}
          className={`flex-1 border-b-2 py-3 text-center lg:py-2 text-xs font-bold tracking-wider uppercase transition ${
            activeTab === "numeric"
              ? "border-maroon text-maroon"
              : "border-transparent text-slate-500 hover:text-slate-800"
          }`}
        >
          Tab 1: Numeric Entry ({recordedCount}/{roster.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab("shotChart")}
          className={`flex-1 border-b-2 py-3 text-center lg:py-2 text-xs font-bold tracking-wider uppercase transition ${
            activeTab === "shotChart"
              ? "border-maroon text-maroon"
              : "border-transparent text-slate-500 hover:text-slate-800"
          }`}
        >
          Tab 2: Shot Chart ({markers.length} {markers.length === 1 ? "marker" : "markers"})
        </button>
      </div>

      {/* Tab 1: Numeric Entry (Athlete Accordion Cards) */}
      {activeTab === "numeric" && (
        // Desktop: this tab is the part that scrolls (see the note at the top of this return).
        <div className="space-y-3 lg:-mx-1 lg:min-h-0 lg:flex-1 lg:overflow-y-auto lg:px-1 lg:pb-1">
          {/* Global Accordion Controls */}
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Click athlete card to expand or edit</span>
            <div className="space-x-3">
              <button
                type="button"
                onClick={expandAll}
                className="font-medium text-navy hover:underline"
              >
                Expand All
              </button>
              <span>•</span>
              <button
                type="button"
                onClick={collapseAll}
                className="font-medium text-navy hover:underline"
              >
                Collapse All
              </button>
            </div>
          </div>

          {/* Roster Athlete Accordions */}
          {roster.map((athlete) => {
            const isExpanded = !!expandedAthletes[athlete.id];
            const state = getAthleteState(athlete.id);
            const shooting = getAthleteShooting(athlete.id);
            const done = isAthleteDone(athlete.id);

            return (
              <div
                key={athlete.id}
                className={`overflow-hidden rounded-2xl border transition-[border-color,box-shadow,background-color] ${
                  isExpanded
                    ? "border-maroon bg-white shadow-md ring-1 ring-maroon/20"
                    : "border-slate-200 bg-white shadow-xs hover:border-slate-300"
                }`}
              >
                {/* Accordion Header */}
                <button
                  type="button"
                  onClick={() => toggleExpanded(athlete.id)}
                  className="flex w-full items-center justify-between p-4 text-left transition hover:bg-slate-50/50 lg:py-2.5"
                >
                  <div className="flex items-center gap-3">
                    {/* Completion Status Circle */}
                    <div
                      className={`flex h-6 w-6 items-center justify-center rounded-full text-xs font-bold transition ${
                        done
                          ? "bg-emerald-500 text-white shadow-xs"
                          : "border-2 border-slate-300 text-transparent"
                      }`}
                      title={done ? "Stats entered" : "No stats yet"}
                    >
                      <Check className="h-3.5 w-3.5 stroke-[3]" />
                    </div>

                    {/* Jersey Badge */}
                    <span className="flex h-7 w-8 items-center justify-center rounded-md bg-slate-100 font-mono text-xs font-bold text-navy">
                      {athlete.jerseyNumber != null ? athlete.jerseyNumber : "--"}
                    </span>

                    {/* Athlete Name */}
                    <div>
                      <div className="font-display text-sm font-bold text-navy">
                        {athlete.firstName} {athlete.lastName}
                      </div>
                      {/* Compact summary badges when collapsed */}
                      {!isExpanded && done && (
                        <div className="mt-0.5 flex flex-wrap gap-1 text-[11px] text-slate-500">
                          {shooting.goals > 0 && (
                            <span className="rounded bg-emerald-50 px-1.5 py-0.2 font-semibold text-emerald-700">
                              {shooting.goals}G
                            </span>
                          )}
                          {state.assists > 0 && (
                            <span className="rounded bg-blue-50 px-1.5 py-0.2 font-semibold text-blue-700">
                              {state.assists}A
                            </span>
                          )}
                          {shooting.shots > 0 && (
                            <span className="rounded bg-slate-100 px-1.5 py-0.2 text-slate-600">
                              {shooting.shots}SH
                            </span>
                          )}
                          {state.saves > 0 && (
                            <span className="rounded bg-indigo-50 px-1.5 py-0.2 font-semibold text-indigo-700">
                              {state.saves}SV
                            </span>
                          )}
                          {isIceHockey && state.penaltyMinutes > 0 && (
                            <span className="rounded bg-amber-50 px-1.5 py-0.2 font-semibold text-amber-700">
                              {state.penaltyMinutes}PIM
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    {isExpanded ? (
                      <ChevronUp className="h-5 w-5 text-slate-400" />
                    ) : (
                      <ChevronDown className="h-5 w-5 text-slate-400" />
                    )}
                  </div>
                </button>

                {/* Accordion Body */}
                {isExpanded && (
                  <div className="border-t border-slate-100 bg-slate-50/50 p-4 space-y-4">
                    {/* Derived Shooting Summary Box */}
                    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3 shadow-xs">
                      <div>
                        <div className="text-[11px] font-semibold text-slate-500 uppercase">
                          Shooting Metrics (Derived dynamically from Shot Chart)
                        </div>
                        <div className="mt-1 flex items-center gap-3 font-mono text-sm">
                          <span className="font-bold text-emerald-600">
                            Goals: {shooting.goals}
                          </span>
                          <span className="text-slate-600">
                            Shots: {shooting.shots}
                          </span>
                          <span className="text-slate-600">
                            On Target: {shooting.shotsOnGoal}
                          </span>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => handleJumpToShotChart(athlete.id)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-maroon bg-maroon/5 px-3 py-1.5 text-xs font-semibold text-maroon hover:bg-maroon hover:text-white transition"
                      >
                        <Crosshair className="h-3.5 w-3.5" />
                        Log shot on chart →
                      </button>
                    </div>

                    {/* Goalkeeper Conditional Toggle */}
                    <div className="rounded-xl border border-slate-200 bg-white p-3 shadow-xs">
                      <div className="flex items-center justify-between">
                        <label
                          htmlFor={`gk-toggle-${athlete.id}`}
                          className="flex items-center gap-2 text-xs font-bold text-navy cursor-pointer"
                        >
                          <Shield className="h-4 w-4 text-blue-600" />
                          <span>Played as Goalkeeper in this game</span>
                        </label>
                        <input
                          id={`gk-toggle-${athlete.id}`}
                          type="checkbox"
                          checked={state.isGoalkeeper}
                          onChange={(e) =>
                            updateAthlete(athlete.id, { isGoalkeeper: e.target.checked })
                          }
                          className="h-4 w-4 rounded border-slate-300 text-maroon focus:ring-maroon"
                        />
                      </div>

                      {state.isGoalkeeper && (
                        <div className="mt-3 grid grid-cols-2 gap-3 border-t border-slate-100 pt-3">
                          <StepperField
                            label="Saves"
                            value={state.saves}
                            onChange={(val) => updateAthlete(athlete.id, { saves: val })}
                          />
                          <StepperField
                            label="Goals Allowed"
                            value={state.goalsAllowed}
                            onChange={(val) =>
                              updateAthlete(athlete.id, { goalsAllowed: val })
                            }
                          />
                        </div>
                      )}
                    </div>

                    {/* Playmaking & Discipline Tier */}
                    <div className="rounded-xl border border-slate-200 bg-white p-3 shadow-xs space-y-3">
                      <div className="text-xs font-bold text-navy uppercase">
                        Playmaking & Discipline
                      </div>
                      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                        <StepperField
                          label="Assists"
                          value={state.assists}
                          onChange={(val) => updateAthlete(athlete.id, { assists: val })}
                        />
                        <StepperField
                          label="Fouls Committed"
                          value={state.foulsCommitted}
                          onChange={(val) =>
                            updateAthlete(athlete.id, { foulsCommitted: val })
                          }
                        />
                        <StepperField
                          label="Fouls Drawn"
                          value={state.foulsDrawn}
                          onChange={(val) =>
                            updateAthlete(athlete.id, { foulsDrawn: val })
                          }
                        />
                        <StepperField
                          label="Yellow Cards"
                          value={state.yellowCards}
                          onChange={(val) =>
                            updateAthlete(athlete.id, { yellowCards: val })
                          }
                        />
                        <StepperField
                          label="Red Cards"
                          value={state.redCards}
                          onChange={(val) =>
                            updateAthlete(athlete.id, { redCards: val })
                          }
                        />
                      </div>

                      {/* Ice Hockey Specific: Penalty Minutes & Infractions */}
                      {isIceHockey && (
                        <div className="mt-3 border-t border-slate-100 pt-3 space-y-3">
                          <div className="flex items-center justify-between">
                            <span className="text-xs font-bold text-slate-700">
                              Ice Hockey Penalties
                            </span>
                            <div className="flex gap-1">
                              <button
                                type="button"
                                onClick={() =>
                                  updateAthlete(athlete.id, {
                                    penaltyMinutes: state.penaltyMinutes + 2,
                                  })
                                }
                                className="rounded bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-900 hover:bg-amber-200"
                              >
                                +2m Minor
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  updateAthlete(athlete.id, {
                                    penaltyMinutes: state.penaltyMinutes + 5,
                                  })
                                }
                                className="rounded bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-900 hover:bg-amber-200"
                              >
                                +5m Major
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  updateAthlete(athlete.id, {
                                    penaltyMinutes: state.penaltyMinutes + 10,
                                  })
                                }
                                className="rounded bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-900 hover:bg-amber-200"
                              >
                                +10m Misconduct
                              </button>
                            </div>
                          </div>

                          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                            <StepperField
                              label="Penalty Minutes (PIM)"
                              value={state.penaltyMinutes}
                              onChange={(val) =>
                                updateAthlete(athlete.id, { penaltyMinutes: val })
                              }
                            />

                            <div>
                              <span className="block text-xs font-semibold text-slate-600 mb-1">
                                Infraction Types
                              </span>
                              <div className="flex flex-wrap gap-1">
                                {HOCKEY_INFRACTIONS.map((infraction) => {
                                  const isSelected = state.infractions.includes(infraction);
                                  return (
                                    <button
                                      key={infraction}
                                      type="button"
                                      onClick={() => {
                                        const next = isSelected
                                          ? state.infractions.filter((i) => i !== infraction)
                                          : [...state.infractions, infraction];
                                        updateAthlete(athlete.id, { infractions: next });
                                      }}
                                      className={`rounded-md px-2 py-1 text-[11px] font-semibold transition ${
                                        isSelected
                                          ? "bg-amber-600 text-white"
                                          : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                                      }`}
                                    >
                                      {infraction}
                                    </button>
                                  );
                                })}
                              </div>
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            );
          })}

          {/* Unattributed Bucket Pseudo-Row */}
          <div
            className={`overflow-hidden rounded-2xl border-2 border-dashed transition-[border-color,box-shadow,background-color] ${
              expandedAthletes["unattributed"]
                ? "border-slate-400 bg-white shadow-md"
                : "border-slate-300 bg-slate-50/70 hover:border-slate-400"
            }`}
          >
            <button
              type="button"
              onClick={() => toggleExpanded("unattributed")}
              className="flex w-full items-center justify-between p-4 text-left transition hover:bg-slate-100/50 lg:py-2.5"
            >
              <div className="flex items-center gap-3">
                <div className="flex h-7 w-7 items-center justify-center rounded-full bg-slate-200 text-slate-700">
                  <HelpCircle className="h-4 w-4" />
                </div>
                <div>
                  <div className="font-display text-sm font-bold text-slate-700">
                    Unattributed Team Bucket
                  </div>
                  <p className="text-xs text-slate-500">
                    Capture team fouls, cards, or shots where individual athlete was unrecorded
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                {expandedAthletes["unattributed"] ? (
                  <ChevronUp className="h-5 w-5 text-slate-400" />
                ) : (
                  <ChevronDown className="h-5 w-5 text-slate-400" />
                )}
              </div>
            </button>

            {expandedAthletes["unattributed"] && (
              <div className="border-t border-dashed border-slate-300 bg-white p-4 space-y-4">
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                  <StepperField
                    label="Unassigned Assists"
                    value={unattributed.assists}
                    onChange={(val) => setUnattributed((s) => ({ ...s, assists: val }))}
                  />
                  <StepperField
                    label="Team Fouls"
                    value={unattributed.foulsCommitted}
                    onChange={(val) =>
                      setUnattributed((s) => ({ ...s, foulsCommitted: val }))
                    }
                  />
                  <StepperField
                    label="Unassigned Saves"
                    value={unattributed.saves}
                    onChange={(val) => setUnattributed((s) => ({ ...s, saves: val }))}
                  />
                  <StepperField
                    label="Yellow Cards"
                    value={unattributed.yellowCards}
                    onChange={(val) =>
                      setUnattributed((s) => ({ ...s, yellowCards: val }))
                    }
                  />
                  <StepperField
                    label="Red Cards"
                    value={unattributed.redCards}
                    onChange={(val) => setUnattributed((s) => ({ ...s, redCards: val }))}
                  />
                  {isIceHockey && (
                    <StepperField
                      label="Bench / Team PIM"
                      value={unattributed.penaltyMinutes}
                      onChange={(val) =>
                        setUnattributed((s) => ({ ...s, penaltyMinutes: val }))
                      }
                    />
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Tab 2: Shot Chart */}
      {activeTab === "shotChart" && (
        // Desktop: the shot chart tab gets the same scrolling box as the numeric tab.
        <div className="lg:-mx-1 lg:min-h-0 lg:flex-1 lg:overflow-y-auto lg:px-1 lg:pb-1">
          <ShotChart
            sport={sport}
            roster={roster}
            markers={markers}
            onAddMarker={(m) => {
              const newMarker: ShotMarker = {
                ...m,
                id: `shot_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
                createdAt: Date.now(),
              };
              setMarkers((prev) => [...prev, newMarker]);
            }}
            onRemoveMarker={(id) => {
              setMarkers((prev) => prev.filter((m) => m.id !== id));
            }}
            onClearAllMarkers={() => setMarkers([])}
            activeShooterId={activeShooterId}
            onSelectActiveShooter={setActiveShooterId}
          />
        </div>
      )}

      {/* Validation & Server Error Display */}
      {(validationError || error) && (
        <div role="alert" className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-xs font-semibold text-red-700">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>{validationError || error}</span>
        </div>
      )}

      {/* Submit Button */}
      <div className="pt-2">
        <button
          type="button"
          onClick={handleFinalSubmit}
          disabled={submitting}
          className="font-display flex w-full min-h-12 items-center justify-center gap-2 rounded-xl bg-maroon px-6 text-sm font-bold tracking-widest text-white uppercase shadow-md transition hover:bg-maroon-light disabled:opacity-50"
        >
          {submitting ? "Saving Box Score..." : "Submit Game Box Score"}
        </button>
      </div>
    </div>
  );
}

/**
 * Accessible Stepper Input Field with 44px min tap targets
 */
function StepperField({
  label,
  value,
  onChange,
  min = 0,
  max = 999,
}: {
  label: string;
  value: number;
  onChange: (val: number) => void;
  min?: number;
  max?: number;
}) {
  const inputId = useId();

  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={inputId} className="text-[11px] font-semibold text-slate-600">
        {label}
      </label>
      <div className="flex items-center rounded-lg border border-slate-200 bg-white shadow-2xs">
        <button
          type="button"
          onClick={() => onChange(Math.max(min, value - 1))}
          disabled={value <= min}
          aria-label={`Decrease ${label}`}
          className="flex h-11 w-11 shrink-0 items-center justify-center text-slate-500 hover:bg-slate-100 disabled:opacity-30 disabled:hover:bg-transparent"
        >
          -
        </button>
        <input
          id={inputId}
          type="number"
          min={min}
          max={max}
          value={value === 0 ? "" : value}
          onChange={(e) => {
            const raw = e.target.value.trim();
            const num = raw === "" ? 0 : Math.max(min, parseInt(raw, 10) || 0);
            onChange(num);
          }}
          placeholder="0"
          className="h-11 w-full min-w-0 border-x border-slate-200 bg-slate-50/50 text-center font-mono text-sm font-bold text-navy outline-none focus:bg-white"
        />
        <button
          type="button"
          onClick={() => onChange(Math.min(max, value + 1))}
          disabled={value >= max}
          aria-label={`Increase ${label}`}
          className="flex h-11 w-11 shrink-0 items-center justify-center text-slate-500 hover:bg-slate-100 disabled:opacity-30 disabled:hover:bg-transparent"
        >
          +
        </button>
      </div>
    </div>
  );
}
