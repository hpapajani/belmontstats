"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Plus } from "lucide-react";
import { AdminPage } from "@/components/admin/page-template";
import { EmptyState } from "@/components/admin/empty-state";
import { Banner } from "@/components/admin/banner";
import { btn, field } from "@/components/admin/page-template";
import type { AdminRosterEntry } from "@/lib/db/roster-admin";
import type { TeamChoice } from "@/lib/admin/team-choices";
import { AddRosterEntryForm, type AddedAthlete } from "./add-roster-entry-form";
import { AddTeamDialog } from "./add-team-dialog";
import { BulkRosterForm } from "./bulk-roster-form";
import { RosterEntryRow } from "./roster-entry-row";

export interface RosterTeam {
  teamId: string;
  label: string;
  seasonLabel: string;
  count: number;
}

/**
 * The two-pane Rosters screen. State kept here (like variables in one Python object):
 *  - which team is selected and its roster (fetched when you click a team, no page reload)
 *  - each team's athlete count (updated locally as you add and remove)
 *  - the "Added Sarah Chen..." message and which row to highlight
 */
export function RosterWorkspace({
  teams,
  initialTeamId,
  teamChoices,
}: {
  teams: RosterTeam[];
  initialTeamId: string | null;
  teamChoices: TeamChoice[];
}) {
  const [selectedId, setSelectedId] = useState<string | null>(teams.some((t) => t.teamId === initialTeamId) ? initialTeamId : null);
  const [counts, setCounts] = useState<Record<string, number>>(Object.fromEntries(teams.map((t) => [t.teamId, t.count])));
  const [season, setSeason] = useState("");
  const [roster, setRoster] = useState<AdminRosterEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [highlightId, setHighlightId] = useState<string | null>(null);
  const [addedMessage, setAddedMessage] = useState<string | null>(null);
  const [addedAny, setAddedAny] = useState(false);
  const [addTeamOpen, setAddTeamOpen] = useState(false);
  const loadSeq = useRef(0); // ignores a slow answer that arrives after you already clicked another team

  const seasons = useMemo(() => [...new Set(teams.map((t) => t.seasonLabel))], [teams]);
  const visibleTeams = teams.filter((t) => !season || t.seasonLabel === season);
  const selected = teams.find((t) => t.teamId === selectedId) ?? null;

  /** Fetches the selected team's roster and keeps its count in step. Returns the fresh roster. */
  const loadRoster = useCallback(async (teamId: string): Promise<AdminRosterEntry[]> => {
    const seq = ++loadSeq.current;
    setLoading(true);
    setLoadError(null);
    try {
      const res = await fetch(`/api/admin/rosters/${teamId}`, { cache: "no-store" });
      const body = await res.json();
      if (!res.ok) throw new Error(body.message ?? "Could not load this roster");
      if (seq !== loadSeq.current) return body.roster;
      setRoster(body.roster);
      setCounts((c) => ({ ...c, [teamId]: body.roster.length }));
      return body.roster as AdminRosterEntry[];
    } catch (e) {
      if (seq === loadSeq.current) setLoadError(e instanceof Error ? e.message : "Could not load this roster");
      return [];
    } finally {
      if (seq === loadSeq.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (selectedId) void loadRoster(selectedId);
  }, [selectedId, loadRoster]);

  function selectTeam(teamId: string) {
    setSelectedId(teamId);
    setHighlightId(null);
    setAddedMessage(null);
    setAddedAny(false);
    // Put the team in the address bar (so a reload or a shared link comes back here) without reloading.
    window.history.replaceState(null, "", `/admin/rosters?teamId=${teamId}`);
  }

  /** "Next team": the next team that still needs a roster, otherwise simply the next one down the list. */
  function nextTeam() {
    const list = visibleTeams;
    const i = list.findIndex((t) => t.teamId === selectedId);
    const after = [...list.slice(i + 1), ...list.slice(0, i)];
    const target = after.find((t) => (counts[t.teamId] ?? 0) === 0) ?? after[0];
    if (target) selectTeam(target.teamId);
  }

  async function handleAdded(info: AddedAthlete) {
    if (!selectedId) return;
    const fresh = await loadRoster(selectedId);
    setHighlightId(info.athleteId);
    setAddedAny(true);
    setAddedMessage(`Added ${info.name}, ${info.gradeText} (${fresh.length} on roster)`);
  }

  const countText = (n: number) => (n === 0 ? "Needs roster" : String(n));

  return (
    <AdminPage
      title="Rosters"
      action={
        <button type="button" onClick={() => setAddTeamOpen(true)} className={`${btn.base} ${btn.primary}`}>
          <Plus size={16} aria-hidden="true" />
          Add team
        </button>
      }
    >
      {teams.length === 0 ? (
        <EmptyState
          message="No teams yet. Add your first team."
          action={
            <button type="button" onClick={() => setAddTeamOpen(true)} className={`${btn.base} ${btn.secondary}`}>
              Add team
            </button>
          }
        />
      ) : (
        <div className="grid gap-6 md:grid-cols-[18rem_minmax(0,1fr)]">
          {/* LEFT: phone shows a picker, laptop shows the list */}
          <div>
            <label className="t-label block md:hidden">
              Team
              <select value={selectedId ?? ""} onChange={(e) => e.target.value && selectTeam(e.target.value)} className={`${field} mt-1`}>
                <option value="">Choose a team</option>
                {teams.map((t) => (
                  <option key={t.teamId} value={t.teamId}>
                    {t.label} · {countText(counts[t.teamId] ?? 0)}
                  </option>
                ))}
              </select>
            </label>

            <nav aria-label="Teams" className="hidden md:block">
              {seasons.length > 1 && (
                <label className="t-label mb-2 block">
                  Season
                  <select value={season} onChange={(e) => setSeason(e.target.value)} className={`${field} mt-1`}>
                    <option value="">All seasons</option>
                    {seasons.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <h2 className="t-th mb-1 px-3">Teams</h2>
              <ul className="border-t border-line">
                {visibleTeams.map((t) => {
                  const n = counts[t.teamId] ?? 0;
                  const current = t.teamId === selectedId;
                  return (
                    <li key={t.teamId} className="border-b border-line">
                      <button
                        type="button"
                        onClick={() => selectTeam(t.teamId)}
                        aria-current={current ? "true" : undefined}
                        className={`t-body flex min-h-11 w-full items-center justify-between gap-2 px-3 text-left hover:bg-raise ${current ? "bg-raise font-semibold" : ""}`}
                      >
                        <span>{t.label}</span>
                        <span className={`tabular-nums ${n === 0 ? "text-warning" : "text-muted"}`}>{countText(n)}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </nav>
          </div>

          {/* RIGHT: the editor */}
          <section aria-live="off" className="min-w-0">
            {!selected ? (
              <EmptyState message="Choose a team to see and edit its roster." />
            ) : (
              <>
                <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                  <h2 className="t-section">
                    {selected.label} · {selected.seasonLabel} · {counts[selected.teamId] ?? 0} {(counts[selected.teamId] ?? 0) === 1 ? "athlete" : "athletes"}
                  </h2>
                  {addedAny && (
                    <button type="button" onClick={nextTeam} className={`${btn.base} ${btn.secondary}`}>
                      Next team
                    </button>
                  )}
                </div>

                <AddRosterEntryForm teamId={selected.teamId} onAdded={handleAdded} />
                <p role="status" className="t-body mt-2 min-h-[22px] font-semibold">
                  {addedMessage}
                </p>

                {loadError && (
                  <div className="my-3">
                    <Banner variant="danger" title={loadError}>
                      <button type="button" onClick={() => void loadRoster(selected.teamId)} className="text-link underline">
                        Try again
                      </button>
                    </Banner>
                  </div>
                )}

                <div className="mt-2 border-t border-line">
                  {loading && roster.length === 0 ? (
                    <p className="t-body py-4 text-muted">Loading roster…</p>
                  ) : roster.length === 0 && !loadError ? (
                    <EmptyState message="No athletes on this team yet. Add the first one above." />
                  ) : (
                    <ul>
                      {roster.map((entry) => (
                        <RosterEntryRow
                          key={entry.athleteId}
                          teamId={selected.teamId}
                          teamLabel={selected.label}
                          entry={entry}
                          highlighted={entry.athleteId === highlightId}
                          onChanged={async () => { await loadRoster(selected.teamId); }}
                        />
                      ))}
                    </ul>
                  )}
                </div>

                <details className="mt-6 border-t border-line pt-4">
                  <summary className="t-section cursor-pointer">Bulk paste</summary>
                  <div className="mt-3">
                    <BulkRosterForm teamId={selected.teamId} onImported={async () => { await loadRoster(selected.teamId); }} />
                  </div>
                </details>
              </>
            )}
          </section>
        </div>
      )}

      <AddTeamDialog open={addTeamOpen} onClose={() => setAddTeamOpen(false)} choices={teamChoices} />
    </AdminPage>
  );
}
