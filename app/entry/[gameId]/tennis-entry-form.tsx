"use client";

import { useState, useEffect, useId } from "react";
import type { EntryPageAthlete } from "@/lib/db/entry-page-data";
import { Check, AlertTriangle, ChevronDown, ChevronUp, Trophy } from "lucide-react";

export interface TennisEntryFormProps {
  gameId: string;
  roster: EntryPageAthlete[];
  contributorName: string;
  onContributorNameChange: (name: string) => void;
  onSubmitStats: (stats: { athleteId: string; statFields: unknown }[]) => Promise<void>;
  submitting: boolean;
  error: string | null;
}

export type TennisMatchResult = "win" | "loss";

export interface AthleteTennisState {
  flight: string;
  matchResult: TennisMatchResult | "";
  setsWon: number;
  setsLost: number;
  scoreDetail: string;
}

const TENNIS_FLIGHTS = [
  "1st Singles",
  "2nd Singles",
  "3rd Singles",
  "1st Doubles",
  "2nd Doubles",
  "Exhibition",
] as const;

const DRAFT_KEY_PREFIX = "varsity_entry_draft_tennis_";

function initialTennisState(defaultFlight: string = "1st Singles"): AthleteTennisState {
  return {
    flight: defaultFlight,
    matchResult: "",
    setsWon: 0,
    setsLost: 0,
    scoreDetail: "",
  };
}

export function TennisEntryForm({
  gameId,
  roster,
  contributorName,
  onContributorNameChange,
  onSubmitStats,
  submitting,
  error,
}: TennisEntryFormProps) {
  const [athleteStates, setAthleteStates] = useState<Record<string, AthleteTennisState>>({});
  const [expandedAthletes, setExpandedAthletes] = useState<Record<string, boolean>>({});
  const [draftRestored, setDraftRestored] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);

  // Restore draft
  useEffect(() => {
    try {
      const raw = localStorage.getItem(`${DRAFT_KEY_PREFIX}${gameId}`);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed.athleteStates) setAthleteStates(parsed.athleteStates);
        if (parsed.contributorName) {
          onContributorNameChange(parsed.contributorName);
        }
        setDraftRestored(true);
      }
    } catch {}
  }, [gameId, onContributorNameChange]);

  // Persist draft
  useEffect(() => {
    try {
      const draft = {
        athleteStates,
        contributorName,
        savedAt: Date.now(),
      };
      localStorage.setItem(`${DRAFT_KEY_PREFIX}${gameId}`, JSON.stringify(draft));
    } catch {}
  }, [athleteStates, contributorName, gameId]);

  function clearDraft() {
    if (window.confirm("Discard saved tennis draft?")) {
      try {
        localStorage.removeItem(`${DRAFT_KEY_PREFIX}${gameId}`);
      } catch {}
      setAthleteStates({});
      setDraftRestored(false);
    }
  }

  function getAthleteState(athleteId: string, index: number): AthleteTennisState {
    return (
      athleteStates[athleteId] ??
      initialTennisState(TENNIS_FLIGHTS[Math.min(index, TENNIS_FLIGHTS.length - 1)])
    );
  }

  function updateAthlete(athleteId: string, updates: Partial<AthleteTennisState>, index: number) {
    setAthleteStates((prev) => ({
      ...prev,
      [athleteId]: {
        ...(prev[athleteId] ??
          initialTennisState(TENNIS_FLIGHTS[Math.min(index, TENNIS_FLIGHTS.length - 1)])),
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
    const next: Record<string, boolean> = {};
    for (const a of roster) next[a.id] = true;
    setExpandedAthletes(next);
  }

  function collapseAll() {
    setExpandedAthletes({});
  }

  function isAthleteDone(athleteId: string, index: number): boolean {
    const s = getAthleteState(athleteId, index);
    return s.matchResult !== "" || s.setsWon > 0 || s.setsLost > 0;
  }

  // Live Team Score Tally
  const teamWins = Object.values(athleteStates).filter((s) => s.matchResult === "win").length;
  const teamLosses = Object.values(athleteStates).filter((s) => s.matchResult === "loss").length;
  const recordedCount = roster.filter((a, idx) => isAthleteDone(a.id, idx)).length;

  async function handleFinalSubmit(e: React.FormEvent) {
    e.preventDefault();
    setValidationError(null);

    if (!contributorName.trim()) {
      setValidationError("Please enter your name or initials before submitting.");
      return;
    }

    const statsPayload: { athleteId: string; statFields: unknown }[] = [];

    for (let idx = 0; idx < roster.length; idx++) {
      const a = roster[idx];
      if (!a) continue;
      const s = getAthleteState(a.id, idx);
      if (s.matchResult !== "") {
        statsPayload.push({
          athleteId: a.id,
          statFields: {
            matchResult: s.matchResult,
            setsWon: s.setsWon || 0,
            setsLost: s.setsLost || 0,
          },
        });
      }
    }

    if (statsPayload.length === 0) {
      setValidationError("Please record a match result (Win / Loss) for at least one flight.");
      return;
    }

    await onSubmitStats(statsPayload);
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
        <label htmlFor="tennisContributorName" className="block text-xs font-semibold text-slate-700 lg:shrink-0">
          Your Name or Initials <span className="text-red-500">*</span>
        </label>
        <input
          id="tennisContributorName"
          type="text"
          value={contributorName}
          onChange={(e) => onContributorNameChange(e.target.value)}
          placeholder="e.g. Coach Smith, Scorekeeper JD"
          required
          className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-navy lg:mt-0 lg:py-1.5 outline-none focus:border-maroon focus:bg-white focus:ring-1 focus:ring-maroon"
        />
      </div>

      {/* Sticky Team Match Score Tally */}
      <div className="sticky top-2 z-20 rounded-2xl border border-slate-200 bg-white/95 p-4 shadow-md backdrop-blur-md lg:px-4 lg:py-3">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
          <div className="flex items-center gap-2">
            <Trophy className="h-4 w-4 text-maroon" />
            <span className="font-display text-xs font-bold tracking-wider text-navy uppercase">
              Team Match Flight Tally
            </span>
          </div>
          <div className="text-xs font-medium text-slate-600">
            {recordedCount} / {roster.length} flights recorded
          </div>
        </div>

        {/* Live score comparison */}
        <div className="mt-3 flex items-center justify-center gap-6 py-1">
          <div className="text-center">
            <div className="text-[10px] font-semibold text-slate-500 uppercase">Our Team</div>
            <div className="font-display text-3xl font-bold text-emerald-600">{teamWins}</div>
          </div>
          <div className="font-display text-xl font-bold text-slate-300">vs</div>
          <div className="text-center">
            <div className="text-[10px] font-semibold text-slate-500 uppercase">Opponent</div>
            <div className="font-display text-3xl font-bold text-slate-700">{teamLosses}</div>
          </div>
        </div>
      </div>

      {/* Accordion Controls */}
      <div className="flex items-center justify-between text-xs text-slate-500">
        <span>Click flight card to enter match scores</span>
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

      {/* Athlete Cards (the part that scrolls on desktop; the small side padding keeps card
          shadows from being cut off at the scroll edge) */}
      <div className="space-y-3 lg:-mx-1 lg:min-h-0 lg:flex-1 lg:overflow-y-auto lg:px-1 lg:pb-1">
        {roster.map((athlete, idx) => {
          const isExpanded = !!expandedAthletes[athlete.id];
          const state = getAthleteState(athlete.id, idx);
          const done = isAthleteDone(athlete.id, idx);

          return (
            <div
              key={athlete.id}
              className={`overflow-hidden rounded-2xl border transition-[border-color,box-shadow,background-color] ${
                isExpanded
                  ? "border-maroon bg-white shadow-md ring-1 ring-maroon/20"
                  : "border-slate-200 bg-white shadow-xs hover:border-slate-300"
              }`}
            >
              {/* Header */}
              <button
                type="button"
                onClick={() => toggleExpanded(athlete.id)}
                className="flex w-full items-center justify-between p-4 text-left transition hover:bg-slate-50/50 lg:py-2.5"
              >
                <div className="flex items-center gap-3">
                  <div
                    className={`flex h-6 w-6 items-center justify-center rounded-full text-xs font-bold transition ${
                      done
                        ? "bg-emerald-500 text-white shadow-xs"
                        : "border-2 border-slate-300 text-transparent"
                    }`}
                  >
                    <Check className="h-3.5 w-3.5 stroke-[3]" />
                  </div>

                  <span className="rounded bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-600">
                    {state.flight}
                  </span>

                  <div>
                    <div className="font-display text-sm font-bold text-navy">
                      {athlete.firstName} {athlete.lastName}
                    </div>
                    {/* Compact Stat Summary */}
                    {state.matchResult && (
                      <div className="mt-0.5 flex items-center gap-2 text-[11px]">
                        <span
                          className={`rounded px-1.5 py-0.2 font-bold uppercase ${
                            state.matchResult === "win"
                              ? "bg-emerald-100 text-emerald-800"
                              : "bg-slate-100 text-slate-700"
                          }`}
                        >
                          {state.matchResult}
                        </span>
                        <span className="text-slate-500">
                          Sets: {state.setsWon}-{state.setsLost}
                        </span>
                        {state.scoreDetail && (
                          <span className="font-mono text-slate-600">({state.scoreDetail})</span>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  {state.matchResult && (
                    <span
                      className={`font-display text-xs font-bold uppercase ${
                        state.matchResult === "win" ? "text-emerald-600" : "text-slate-500"
                      }`}
                    >
                      {state.matchResult}
                    </span>
                  )}
                  {isExpanded ? (
                    <ChevronUp className="h-5 w-5 text-slate-400" />
                  ) : (
                    <ChevronDown className="h-5 w-5 text-slate-400" />
                  )}
                </div>
              </button>

              {/* Body */}
              {isExpanded && (
                <div className="border-t border-slate-100 bg-slate-50/50 p-4 space-y-4">
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    {/* Flight Designation */}
                    <div>
                      <label htmlFor={`flight-${athlete.id}`} className="block text-xs font-semibold text-slate-600 mb-1">
                        Flight Slot
                      </label>
                      <select
                        id={`flight-${athlete.id}`}
                        value={state.flight}
                        onChange={(e) => updateAthlete(athlete.id, { flight: e.target.value }, idx)}
                        className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-navy outline-none focus:border-maroon focus:ring-1 focus:ring-maroon"
                      >
                        {TENNIS_FLIGHTS.map((f) => (
                          <option key={f} value={f}>
                            {f}
                          </option>
                        ))}
                      </select>
                    </div>

                    {/* Result (Win / Loss segmented button) */}
                    <div>
                      <span className="block text-xs font-semibold text-slate-600 mb-1">
                        Match Outcome
                      </span>
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            updateAthlete(athlete.id, { matchResult: "win" }, idx)
                          }
                          className={`min-h-11 rounded-lg border px-3 py-2 text-xs font-bold uppercase transition ${
                            state.matchResult === "win"
                              ? "border-emerald-500 bg-emerald-600 text-white shadow-xs"
                              : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                          }`}
                        >
                          Win
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            updateAthlete(athlete.id, { matchResult: "loss" }, idx)
                          }
                          className={`min-h-11 rounded-lg border px-3 py-2 text-xs font-bold uppercase transition ${
                            state.matchResult === "loss"
                              ? "border-slate-600 bg-slate-700 text-white shadow-xs"
                              : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                          }`}
                        >
                          Loss
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Sets Won / Lost Steppers & Score detail */}
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <StepperField
                      label="Sets Won"
                      value={state.setsWon}
                      max={3}
                      onChange={(val) => updateAthlete(athlete.id, { setsWon: val }, idx)}
                    />
                    <StepperField
                      label="Sets Lost"
                      value={state.setsLost}
                      max={3}
                      onChange={(val) => updateAthlete(athlete.id, { setsLost: val }, idx)}
                    />
                    <div className="flex flex-col gap-1">
                      <label htmlFor={`scoreDetail-${athlete.id}`} className="text-[11px] font-semibold text-slate-600">
                        Score Details
                      </label>
                      <input
                        id={`scoreDetail-${athlete.id}`}
                        type="text"
                        value={state.scoreDetail}
                        onChange={(e) =>
                          updateAthlete(athlete.id, { scoreDetail: e.target.value }, idx)
                        }
                        placeholder="e.g. 6-4, 7-5"
                        className="h-11 rounded-lg border border-slate-200 bg-white px-3 font-mono text-sm text-navy outline-none focus:border-maroon focus:ring-1 focus:ring-maroon"
                      />
                    </div>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Error and Submit */}
      {(validationError || error) && (
        <div role="alert" className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-xs font-semibold text-red-700">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>{validationError || error}</span>
        </div>
      )}

      <div className="pt-2">
        <button
          type="button"
          onClick={handleFinalSubmit}
          disabled={submitting}
          className="font-display flex w-full min-h-12 items-center justify-center gap-2 rounded-xl bg-maroon px-6 text-sm font-bold tracking-widest text-white uppercase shadow-md transition hover:bg-maroon-light disabled:opacity-50"
        >
          {submitting ? "Saving Box Score..." : "Submit Tennis Match Flights"}
        </button>
      </div>
    </div>
  );
}

function StepperField({
  label,
  value,
  onChange,
  min = 0,
  max = 99,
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
