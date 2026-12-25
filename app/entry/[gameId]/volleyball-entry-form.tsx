"use client";

import { useState, useEffect, useId } from "react";
import type { EntryPageAthlete } from "@/lib/db/entry-page-data";
import { Check, AlertTriangle, ChevronDown, ChevronUp, Activity } from "lucide-react";

export interface VolleyballEntryFormProps {
  gameId: string;
  roster: EntryPageAthlete[];
  contributorName: string;
  onContributorNameChange: (name: string) => void;
  onSubmitStats: (stats: { athleteId: string; statFields: unknown }[]) => Promise<void>;
  submitting: boolean;
  error: string | null;
}

export interface AthleteVolleyballState {
  kills: number;
  assists: number;
  digs: number;
  aces: number;
  blocks: number;
}

const DRAFT_KEY_PREFIX = "varsity_entry_draft_volleyball_";

function initialVolleyballState(): AthleteVolleyballState {
  return {
    kills: 0,
    assists: 0,
    digs: 0,
    aces: 0,
    blocks: 0,
  };
}

export function VolleyballEntryForm({
  gameId,
  roster,
  contributorName,
  onContributorNameChange,
  onSubmitStats,
  submitting,
  error,
}: VolleyballEntryFormProps) {
  const [athleteStates, setAthleteStates] = useState<Record<string, AthleteVolleyballState>>({});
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
    if (window.confirm("Discard saved volleyball draft?")) {
      try {
        localStorage.removeItem(`${DRAFT_KEY_PREFIX}${gameId}`);
      } catch {}
      setAthleteStates({});
      setDraftRestored(false);
    }
  }

  function getAthleteState(athleteId: string): AthleteVolleyballState {
    return athleteStates[athleteId] ?? initialVolleyballState();
  }

  function updateAthlete(athleteId: string, updates: Partial<AthleteVolleyballState>) {
    setAthleteStates((prev) => ({
      ...prev,
      [athleteId]: {
        ...(prev[athleteId] ?? initialVolleyballState()),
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

  function isAthleteDone(athleteId: string): boolean {
    const s = getAthleteState(athleteId);
    return s.kills > 0 || s.assists > 0 || s.digs > 0 || s.aces > 0 || s.blocks > 0;
  }

  // Live Team Auto-Tallies
  const totalKills = Object.values(athleteStates).reduce((sum, s) => sum + (s.kills || 0), 0);
  const totalAssists = Object.values(athleteStates).reduce((sum, s) => sum + (s.assists || 0), 0);
  const totalDigs = Object.values(athleteStates).reduce((sum, s) => sum + (s.digs || 0), 0);
  const totalAces = Object.values(athleteStates).reduce((sum, s) => sum + (s.aces || 0), 0);
  const totalBlocks = Object.values(athleteStates).reduce((sum, s) => sum + (s.blocks || 0), 0);

  const recordedCount = roster.filter((a) => isAthleteDone(a.id)).length;
  const progressPct = roster.length > 0 ? Math.round((recordedCount / roster.length) * 100) : 0;

  async function handleFinalSubmit(e: React.FormEvent) {
    e.preventDefault();
    setValidationError(null);

    if (!contributorName.trim()) {
      setValidationError("Please enter your name or initials before submitting.");
      return;
    }

    const statsPayload: { athleteId: string; statFields: unknown }[] = [];

    for (const a of roster) {
      const s = getAthleteState(a.id);
      if (isAthleteDone(a.id)) {
        statsPayload.push({
          athleteId: a.id,
          statFields: {
            kills: s.kills,
            assists: s.assists,
            digs: s.digs,
            aces: s.aces,
            blocks: s.blocks,
          },
        });
      }
    }

    if (statsPayload.length === 0) {
      setValidationError("Please enter stats for at least one player before submitting.");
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
        <label htmlFor="vbContributorName" className="block text-xs font-semibold text-slate-700 lg:shrink-0">
          Your Name or Initials <span className="text-red-500">*</span>
        </label>
        <input
          id="vbContributorName"
          type="text"
          value={contributorName}
          onChange={(e) => onContributorNameChange(e.target.value)}
          placeholder="e.g. Coach Smith, Scorekeeper JD"
          required
          className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-navy lg:mt-0 lg:py-1.5 outline-none focus:border-maroon focus:bg-white focus:ring-1 focus:ring-maroon"
        />
      </div>

      {/* Sticky Team Auto-Tally Summary Strip */}
      <div className="sticky top-2 z-20 rounded-2xl border border-slate-200 bg-white/95 p-4 shadow-md backdrop-blur-md lg:px-4 lg:py-3">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
          <div className="flex items-center gap-2">
            <Activity className="h-4 w-4 text-maroon" />
            <span className="font-display text-xs font-bold tracking-wider text-navy uppercase">
              Volleyball Match Totals
            </span>
          </div>
          <div className="flex items-center gap-2 text-xs font-medium text-slate-600">
            <span>
              {recordedCount} / {roster.length} players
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
        <div className="mt-3 grid grid-cols-5 gap-2 text-center">
          <div className="rounded-lg bg-slate-50 px-2 py-1.5 border border-slate-100">
            <div className="text-[10px] font-semibold text-slate-500 uppercase">Kills</div>
            <div className="font-display text-lg font-bold text-emerald-600">{totalKills}</div>
          </div>
          <div className="rounded-lg bg-slate-50 px-2 py-1.5 border border-slate-100">
            <div className="text-[10px] font-semibold text-slate-500 uppercase">Assists</div>
            <div className="font-display text-lg font-bold text-navy">{totalAssists}</div>
          </div>
          <div className="rounded-lg bg-slate-50 px-2 py-1.5 border border-slate-100">
            <div className="text-[10px] font-semibold text-slate-500 uppercase">Digs</div>
            <div className="font-display text-lg font-bold text-blue-600">{totalDigs}</div>
          </div>
          <div className="rounded-lg bg-slate-50 px-2 py-1.5 border border-slate-100">
            <div className="text-[10px] font-semibold text-slate-500 uppercase">Aces</div>
            <div className="font-display text-lg font-bold text-amber-600">{totalAces}</div>
          </div>
          <div className="rounded-lg bg-slate-50 px-2 py-1.5 border border-slate-100">
            <div className="text-[10px] font-semibold text-slate-500 uppercase">Blocks</div>
            <div className="font-display text-lg font-bold text-maroon">{totalBlocks}</div>
          </div>
        </div>
      </div>

      {/* Accordion Controls */}
      <div className="flex items-center justify-between text-xs text-slate-500">
        <span>Click player card to record set & match stats</span>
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
        {roster.map((athlete) => {
          const isExpanded = !!expandedAthletes[athlete.id];
          const state = getAthleteState(athlete.id);
          const done = isAthleteDone(athlete.id);
          const points = state.kills + state.aces + state.blocks;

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

                  <span className="flex h-7 w-8 items-center justify-center rounded-md bg-slate-100 font-mono text-xs font-bold text-navy">
                    {athlete.jerseyNumber != null ? athlete.jerseyNumber : "--"}
                  </span>

                  <div>
                    <div className="font-display text-sm font-bold text-navy">
                      {athlete.firstName} {athlete.lastName}
                    </div>
                    {/* Compact Stat Summary */}
                    {done && (
                      <div className="mt-0.5 flex flex-wrap gap-1 text-[11px] text-slate-500">
                        {state.kills > 0 && (
                          <span className="font-semibold text-emerald-700">
                            {state.kills} Kills
                          </span>
                        )}
                        {state.assists > 0 && <span>• {state.assists} Ast</span>}
                        {state.digs > 0 && <span>• {state.digs} Digs</span>}
                        {state.aces > 0 && <span>• {state.aces} Aces</span>}
                        {state.blocks > 0 && <span>• {state.blocks} Blk</span>}
                      </div>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  {points > 0 && (
                    <span className="rounded-full bg-slate-100 px-2 py-0.5 font-mono text-xs font-bold text-navy">
                      {points} pts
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
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                    <StepperField
                      label="Kills"
                      value={state.kills}
                      onChange={(val) => updateAthlete(athlete.id, { kills: val })}
                    />
                    <StepperField
                      label="Assists"
                      value={state.assists}
                      onChange={(val) => updateAthlete(athlete.id, { assists: val })}
                    />
                    <StepperField
                      label="Digs"
                      value={state.digs}
                      onChange={(val) => updateAthlete(athlete.id, { digs: val })}
                    />
                    <StepperField
                      label="Aces"
                      value={state.aces}
                      onChange={(val) => updateAthlete(athlete.id, { aces: val })}
                    />
                    <StepperField
                      label="Blocks"
                      value={state.blocks}
                      onChange={(val) => updateAthlete(athlete.id, { blocks: val })}
                    />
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
          {submitting ? "Saving Box Score..." : "Submit Volleyball Stats"}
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
