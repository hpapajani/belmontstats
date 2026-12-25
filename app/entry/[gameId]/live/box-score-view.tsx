"use client";

import { useState } from "react";
import { atLimit, LIVE_ACTIONS, type LiveSport } from "@/config/live-actions";
import type { EntryPageAthlete } from "@/lib/db/entry-page-data";
import { BOX_COLUMNS, cardStatusFor, countsFor, type Play } from "@/lib/entry/live-model";
import { displayNumber } from "./track-view";
import { BIG_BUTTON, Sheet, buzz, cn } from "./ui";

/**
 * The box score so far, worked out from the plays (never typed in).
 * Tap a player to fix a stat: each + adds a play and each - removes that player's latest play of that kind,
 * so the totals, the Plays list and the shot map always agree.
 */
export function BoxScoreView({
  sport,
  roster,
  plays,
  onAdd,
  onRemoveLatest,
}: {
  sport: LiveSport;
  roster: EntryPageAthlete[];
  plays: readonly Play[];
  onAdd: (type: string, athleteId: string | null) => void;
  onRemoveLatest: (type: string, athleteId: string | null) => void;
}) {
  const [editing, setEditing] = useState<string | null | undefined>(undefined); // undefined = closed, null = Unknown player
  const columns = BOX_COLUMNS[sport];
  const rows = [...roster.map((a) => a.id as string | null), null].filter((id) => plays.some((p) => p.athleteId === id));
  const labelOf = (id: string | null) => {
    if (id === null) return "Unknown player";
    const a = roster.find((r) => r.id === id)!;
    return `#${displayNumber(a)} ${a.lastName}`;
  };

  if (plays.length === 0) {
    return (
      <div className="px-6 py-14 text-center leading-normal text-muted">
        <strong className="mb-1 block text-[17px] text-fg">Nothing to total yet</strong>
        The box score fills in as you record plays.
      </div>
    );
  }

  const editCounts = editing === undefined ? {} : countsFor(plays, editing);
  return (
    <>
      <table className="w-full border-collapse text-sm">
        <thead>
          <tr>
            <th className="py-1.5 text-left text-[11px] font-bold text-muted">Player</th>
            {columns.map((c) => (
              <th key={c.abbr} title={c.label} className="px-0.5 py-1.5 text-right text-[11px] font-bold text-muted">
                {c.abbr}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((id) => {
            const counts = countsFor(plays, id);
            const status = cardStatusFor(sport, plays, id);
            return (
              <tr
                key={id ?? "?"}
                tabIndex={0}
                onClick={() => setEditing(id)}
                onKeyDown={(e) => e.key === "Enter" && setEditing(id)}
                className="h-12 cursor-pointer border-t border-line transition-colors duration-150 active:bg-raise [@media(hover:hover)_and_(pointer:fine)]:hover:bg-raise"
              >
                <td className="whitespace-nowrap font-bold">
                  {labelOf(id)}
                  {status !== "none" && <span className={cn("ml-1 rounded-md px-1.5 py-px align-[1px] text-[10px] font-extrabold", status === "red" ? "bg-[#c93a3a] text-white" : "bg-[#f5c542] text-[#1a1400]")}>{status === "red" ? "Ejected" : "Yellow card"}</span>}
                </td>
                {columns.map((c) => {
                  const v = c.value(counts);
                  return (
                    <td key={c.abbr} className={cn("px-0.5 text-right font-semibold tabular-nums", v === 0 && "font-normal text-[#5f6a82]")}>
                      {v}
                    </td>
                  );
                })}
              </tr>
            );
          })}
        </tbody>
        <tfoot>
          <tr className="border-t-2 border-track font-extrabold">
            <td className="py-3">Team</td>
            {columns.map((c) => (
              <td key={c.abbr} className="px-0.5 text-right tabular-nums">
                {rows.reduce((sum, id) => sum + c.value(countsFor(plays, id)), 0)}
              </td>
            ))}
          </tr>
        </tfoot>
      </table>
      <p className="mx-0.5 mt-2 text-[13px] leading-snug text-muted">Totals come from your plays. Tap a player to fix a stat; each fix adds or removes a play.</p>

      <Sheet open={editing !== undefined} onClose={() => setEditing(undefined)} label="Edit player stats">
        {editing !== undefined && (
          <>
            <h2 className="mb-1 text-lg font-bold">{labelOf(editing)}</h2>
            <p className="mb-2 text-[13px] text-muted">Use + and − to fix a stat. Fixes are saved like any other play.</p>
            {LIVE_ACTIONS[sport].map((a) => {
              const n = editCounts[a.key] ?? 0;
              const full = editing !== null && atLimit(sport, editCounts, a.key);
              const stepper = "h-12 w-12 rounded-xl border-[1.5px] border-track bg-raise text-[22px] font-bold transition-transform duration-150 active:scale-[0.97] disabled:opacity-35";
              return (
                <div key={a.key} className="grid grid-cols-[1fr_48px_40px_48px] items-center gap-1.5 border-t border-line py-1">
                  <span>
                    {a.label}
                    {a.maxPerPlayer && <em className="block text-xs not-italic text-muted">max {a.maxPerPlayer}</em>}
                  </span>
                  <button type="button" className={stepper} aria-label={`Remove one ${a.label}`} disabled={n === 0} onClick={() => { buzz(); onRemoveLatest(a.key, editing); }}>
                    {"−"}
                  </button>
                  <output className="text-center text-lg font-extrabold">{n}</output>
                  <button type="button" className={stepper} aria-label={`Add one ${a.label}`} disabled={full} onClick={() => { buzz(); onAdd(a.key, editing); }}>
                    +
                  </button>
                </div>
              );
            })}
            <button type="button" className={BIG_BUTTON} onClick={() => setEditing(undefined)}>
              Done
            </button>
          </>
        )}
      </Sheet>
    </>
  );
}

