"use client";

/**
 * The post-game entry form for the five live sports (soccer, field hockey, lacrosse, ice hockey,
 * basketball). It looks like the live screen (dark, big tiles) but nothing is recorded play by play:
 * you tap a player and type in their final numbers from the paper score sheet.
 *
 * Three steps, all in this file:
 *   1. PostGameScreen  - the access-code gate (same cookie as the live screen).
 *   2. PostGameEntry   - the tile grid + stat steppers + Review button.
 *   3. SubmittedSummary - the green "Submitted" screen with Edit / View box score.
 *
 * The numbers live in ONE piece of state: `counts`, a dictionary (like a Python dict of dicts):
 *   { "<athleteId>": { goal: 2, assist: 1 }, "?": { foul: 1 } }
 * "?" is the Unknown player. The key names ("goal", "assist"...) come from config/live-actions.ts,
 * the same list the live screen uses, so the two screens can never disagree.
 */
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { atLimit, cardStatus, LIVE_ACTIONS, type Counts, type LiveSport } from "@/config/live-actions";
import type { StatShape } from "@/config/school.config";
import type { EntryPageAthlete } from "@/lib/db/entry-page-data";
import { statFieldsFromCounts } from "@/lib/db/derive-stats";
import { BOX_COLUMNS } from "@/lib/entry/live-model";
import { displayNumber } from "../live/track-view";
import { BIG_BUTTON, buzz, cn, GHOST_BUTTON, Sheet } from "../live/ui";

type Stage = "checking" | "pin" | "name" | "entry" | "revoked";
/** Everyone's numbers: athlete id (or "?" for Unknown) -> action key -> how many. */
type AllCounts = Record<string, Counts>;

const NAME_KEY = "varsity_live_name"; // the same saved name the live screen uses
const draftKey = (gameId: string) => `varsity_postgame_draft_${gameId}`;
const UNKNOWN = "?";

interface Props {
  gameId: string;
  sport: LiveSport;
  shape: StatShape;
  opponent: string;
  roster: EntryPageAthlete[];
  /** Pre-fills the name box (an admin is "Admin"). */
  defaultName?: string;
}

/** Total of every action for one player (0 means "nothing entered"). */
const totalOf = (c: Counts | undefined) => Object.values(c ?? {}).reduce((a, b) => a + b, 0);

/* ------------------------------------------------------------------ */
/* Step 1: the access-code gate                                        */
/* ------------------------------------------------------------------ */
export function PostGameScreen(props: Props) {
  const [stage, setStage] = useState<Stage>("checking");
  const [name, setName] = useState("");
  const [pin, setPin] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setName(props.defaultName ?? localStorage.getItem(NAME_KEY) ?? "");
    // Is there already a valid cookie (from the live screen, or an earlier visit)?
    // This asks the live "events" route, which only checks the cookie and returns the plays.
    fetch(`/api/entry/${props.gameId}/events`, { credentials: "same-origin" })
      .then((res) => setStage(res.ok ? "name" : res.status === 403 ? "revoked" : "pin"))
      .catch(() => setStage("name")); // no signal: let them in; Submit will find out
  }, [props.gameId, props.defaultName]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (!name.trim()) return setError("Enter your name or initials");
    setBusy(true);
    try {
      if (stage === "pin") {
        const res = await fetch(`/api/entry/${props.gameId}/session`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ pin }),
          credentials: "same-origin",
        });
        if (!res.ok) throw new Error("That code did not work");
      }
      localStorage.setItem(NAME_KEY, name.trim());
      setName(name.trim());
      setStage("entry");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong");
    } finally {
      setBusy(false);
    }
  }

  if (stage === "entry") {
    return <PostGameEntry {...props} contributorName={name} onSessionEnded={() => { setError("Your session ended. Enter the code again. Your numbers are saved on this device."); setStage("pin"); }} />;
  }

  const field = "min-h-12 w-full rounded-xl border border-line bg-bg px-4 text-lg outline-none focus:border-maroon";
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-4 bg-bg p-4 text-fg">
      <div className="rounded-2xl border border-line bg-panel p-6 shadow-sm">
        <h1 className="text-xl font-bold">Enter stats vs. {props.opponent}</h1>
        {stage === "checking" && <p className="mt-3 text-muted">One moment...</p>}
        {stage === "revoked" && <p className="mt-3 text-muted">This access code was revoked. Ask an admin for a new one.</p>}
        {(stage === "pin" || stage === "name") && (
          <form onSubmit={submit} className="mt-4 space-y-4">
            {stage === "pin" && (
              <label className="block text-xs font-semibold text-muted">
                Access code
                <input value={pin} onChange={(e) => setPin(e.target.value)} required inputMode="numeric" autoComplete="off" className={cn(field, "mt-1 tracking-widest")} />
              </label>
            )}
            <label className="block text-xs font-semibold text-muted">
              Your name or initials
              <input value={name} onChange={(e) => setName(e.target.value)} required maxLength={60} autoComplete="off" className={cn(field, "mt-1")} />
            </label>
            {error && <p role="alert" className="text-sm text-red-500">{error}</p>}
            <button type="submit" disabled={busy} className={BIG_BUTTON}>{busy ? "Checking..." : "Continue"}</button>
          </form>
        )}
      </div>
      <Link href={`/entry/${props.gameId}`} className="text-center text-sm text-muted underline">Track the game live instead</Link>
      <Link href={`/entry/${props.gameId}?form=classic`} className="text-center text-sm text-muted underline">Use the old form</Link>
    </main>
  );
}

/* ------------------------------------------------------------------ */
/* Step 2: the grid, the steppers, the review                          */
/* ------------------------------------------------------------------ */
function PostGameEntry({ gameId, sport, shape, opponent, roster, contributorName, onSessionEnded }: Props & { contributorName: string; onSessionEnded: () => void }) {
  const [counts, setCounts] = useState<AllCounts>({});
  const [selected, setSelected] = useState<string | null>(null);
  const [reviewOpen, setReviewOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState<{ corrected: boolean } | null>(null);
  const [restored, setRestored] = useState(false); // show the "Draft restored" note
  const [storageOk, setStorageOk] = useState(true); // false when the browser blocks localStorage
  const [loaded, setLoaded] = useState(false); // true once we have tried to read the draft
  const [desktop, setDesktop] = useState(false); // laptop layout (1024px and wider)?

  // Read the saved draft once, when the screen first appears. (Reading localStorage during the
  // first render would make the server's HTML and the browser's HTML differ, so it waits for here.)
  useEffect(() => {
    try {
      const saved = localStorage.getItem(draftKey(gameId));
      if (saved) {
        const parsed = JSON.parse(saved) as AllCounts;
        if (Object.values(parsed).some((c) => totalOf(c) > 0)) {
          setCounts(parsed);
          setRestored(true);
        }
      }
    } catch {
      setStorageOk(false);
    }
    setLoaded(true);
  }, [gameId]);

  // Save the draft after every change. `loaded` stops us overwriting the draft with {} before it is read.
  useEffect(() => {
    if (!loaded) return;
    try {
      localStorage.setItem(draftKey(gameId), JSON.stringify(counts));
    } catch {
      setStorageOk(false);
    }
  }, [counts, loaded, gameId]);

  // Laptop or phone? Decides between a docked side panel and a bottom sheet.
  useEffect(() => {
    const lg = window.matchMedia("(min-width: 1024px)");
    const update = () => setDesktop(lg.matches);
    update();
    lg.addEventListener("change", update);
    return () => lg.removeEventListener("change", update);
  }, []);

  const byId = useMemo(() => new Map(roster.map((a) => [a.id, a])), [roster]);
  const actions = LIVE_ACTIONS[sport];
  const columns = BOX_COLUMNS[sport];

  /** Add (+1) or remove (-1) one of an action for the selected player. Never goes below 0 or past a limit. */
  const change = useCallback(
    (id: string, key: string, delta: 1 | -1) => {
      setCounts((all) => {
        const mine = { ...(all[id] ?? {}) };
        const next = (mine[key] ?? 0) + delta;
        if (next < 0) return all;
        if (delta === 1 && id !== UNKNOWN && atLimit(sport, mine, key)) return all;
        if (next === 0) delete mine[key];
        else mine[key] = next;
        return { ...all, [id]: mine };
      });
      buzz();
    },
    [sport],
  );

  // Team totals for the strip: EVERYONE, including Unknown (so it matches the paper sheet).
  const everyone = Object.values(counts);
  const totals = columns.slice(0, 6).map((c) => ({ abbr: c.abbr, label: c.label, value: everyone.reduce((sum, personCounts) => sum + c.value(personCounts), 0) }));
  // What will actually be saved: real players only (the database has no row for "Unknown").
  const realPlayers = roster.filter((a) => totalOf(counts[a.id]) > 0);
  const unknownEntered = totalOf(counts[UNKNOWN]) > 0;

  async function submit() {
    setSubmitError(null);
    setSubmitting(true);
    try {
      const stats = realPlayers.map((a) => ({ athleteId: a.id, statFields: statFieldsFromCounts(shape, counts[a.id]!) }));
      const res = await fetch(`/api/entry/${gameId}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        // No access code in the request: the cookie proves who we are.
        body: JSON.stringify({ contributorName, stats }),
      });
      const body = (await res.json().catch(() => null)) as { gameStatus?: string; message?: string } | null;
      if (res.status === 401) return onSessionEnded();
      if (!res.ok) throw new Error(body?.message ?? "Something went wrong. Your numbers are still here, try again.");
      setSubmitted({ corrected: body?.gameStatus === "corrected" || body?.gameStatus === "stats_synced" });
      setReviewOpen(false);
      setSelected(null);
    } catch (err) {
      // The sheet stays open and every number is kept.
      setSubmitError(err instanceof Error ? err.message : "Something went wrong");
    } finally {
      setSubmitting(false);
    }
  }

  function clearDraft() {
    if (!window.confirm("Clear every number you entered on this device?")) return;
    setCounts({});
    setSelected(null);
    setRestored(false);
  }

  const selectedName = selected === null ? null : selected === UNKNOWN ? "Unknown player" : `#${displayNumber(byId.get(selected)!)} ${byId.get(selected)!.lastName}`;
  const selectedCounts = selected ? counts[selected] ?? {} : {};
  const status = selected && selected !== UNKNOWN ? cardStatus(sport, selectedCounts) : "none";

  /** The − count + rows for the selected player. Shown in the docked panel (laptop) or the sheet (phone). */
  const steppers = selected && (
    <div>
      <h2 className="mb-2 text-base font-bold">
        {selectedName}
        {status !== "none" && (
          <span className={cn("ml-2 rounded-md px-1.5 py-px align-[2px] text-[10px] font-extrabold", status === "red" ? "bg-[#c93a3a] text-white" : "bg-[#f5c542] text-[#1a1400]")}>
            {status === "red" ? "Ejected" : "Yellow card"}
          </span>
        )}
      </h2>
      <ul className="divide-y divide-line">
        {actions.map((a) => {
          const n = selectedCounts[a.key] ?? 0;
          const full = selected !== UNKNOWN && atLimit(sport, selectedCounts, a.key);
          const stepper = "inline-flex h-12 w-12 items-center justify-center rounded-xl border-[1.5px] border-track bg-raise text-2xl font-bold text-fg transition-transform duration-150 [touch-action:manipulation] active:scale-[0.95] disabled:cursor-not-allowed disabled:opacity-35";
          return (
            <li key={a.key} className="flex items-center justify-between gap-3 py-2">
              <span className="text-base font-semibold">
                {a.label}
                {full && <small className="ml-2 text-xs font-semibold text-[#f5b94a]">max {a.maxPerPlayer}</small>}
              </span>
              <span className="flex items-center gap-2">
                <button type="button" aria-label={`Remove one ${a.label}`} disabled={n === 0} onClick={() => change(selected, a.key, -1)} className={stepper}>
                  {"−"}
                </button>
                <output className="w-8 text-center text-xl font-extrabold tabular-nums" aria-label={`${a.label} count`}>{n}</output>
                <button type="button" aria-label={`Add one ${a.label}`} disabled={full} onClick={() => change(selected, a.key, 1)} className={stepper}>
                  +
                </button>
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );

  if (submitted) {
    return (
      <Frame opponent={opponent} contributorName={contributorName} pill={{ text: "Submitted", tone: "ok" }}>
        <section className="flex-1 overflow-y-auto p-4">
          <div className="rounded-2xl border border-[#1f8a5b] bg-[#0f2a1d] p-4">
            <h2 className="text-lg font-bold text-[#3ccf7f]">{submitted.corrected ? "Correction submitted" : "Submitted"}</h2>
            <p className="mt-1 text-sm text-[#a9e5c6]">The box score is public now. Recorded by {contributorName}.</p>
            <TotalsGrid totals={totals} />
          </div>
          <Link href={`/box-score/${gameId}`} className={cn(BIG_BUTTON, "flex items-center justify-center")}>View public box score</Link>
          <button type="button" className={GHOST_BUTTON} onClick={() => setSubmitted(null)}>Edit stats</button>
        </section>
      </Frame>
    );
  }

  const nothingToSave = realPlayers.length === 0;
  return (
    <Frame
      opponent={opponent}
      contributorName={contributorName}
      pill={storageOk ? { text: "Draft saved", tone: "ok" } : { text: "Not saved", tone: "wait" }}
      aside={String(realPlayers.length) + (realPlayers.length === 1 ? " player" : " players")}
    >
      {!storageOk && <p className="border-b border-line bg-[#33260c] px-4 py-2 text-[12px] text-[#f5b94a]">This browser cannot save a draft, so keep this page open until you submit.</p>}
      {restored && (
        <p className="flex items-center justify-between gap-2 border-b border-line bg-raise px-4 py-1 text-[13px] text-muted">
          <span>Draft restored</span>
          <button type="button" onClick={clearDraft} className="min-h-11 px-2 font-bold text-fg underline">Clear</button>
        </p>
      )}

      {/* Totals strip: plain numbers in a row, to check against the paper sheet. */}
      <div className="flex justify-between gap-2 border-b border-line px-4 py-2" aria-label="Team totals">
        {totals.map((t) => (
          <div key={t.abbr} className="text-center" title={t.label}>
            <b className="block text-xl font-extrabold tabular-nums leading-tight">{t.value}</b>
            <span className="text-[11px] font-bold text-muted">{t.abbr}</span>
          </div>
        ))}
      </div>

      <div className="flex min-h-0 flex-1 flex-col lg:grid lg:grid-cols-[1fr_470px]">
        {/* Who? The tile grid. */}
        <section aria-label="Players" className="min-h-0 flex-1 overflow-y-auto p-3">
          {!loaded ? (
            <div className="grid grid-cols-4 gap-2 lg:grid-cols-5" aria-busy="true">
              {Array.from({ length: 12 }, (_, i) => <div key={i} className="min-h-[72px] animate-pulse rounded-xl bg-panel" />)}
            </div>
          ) : roster.length === 0 ? (
            <p className="p-6 text-center text-muted">No roster for this game. Ask an admin.</p>
          ) : (
            <div className="grid grid-cols-4 content-start gap-2 lg:grid-cols-5">
              {roster.map((a) => (
                <Tile
                  key={a.id}
                  id={a.id}
                  number={displayNumber(a)}
                  label={a.lastName}
                  goalie={sport !== "basketball" && a.isGoalie}
                  counts={counts[a.id]}
                  sport={sport}
                  selected={selected === a.id}
                  onSelect={setSelected}
                />
              ))}
              <Tile id={UNKNOWN} number="?" label="Unknown" counts={counts[UNKNOWN]} sport={sport} selected={selected === UNKNOWN} onSelect={setSelected} dashed />
            </div>
          )}
        </section>

        {/* What? On a laptop the steppers are docked here; on a phone they open as a sheet below. */}
        <section aria-label="Stats" className="hidden min-h-0 overflow-y-auto border-l border-line p-4 lg:block">
          {steppers || <p className="text-muted">Pick a player to enter their stats.</p>}
        </section>
      </div>

      {/* Done: the hint and the Review button. */}
      <footer className="flex items-center justify-between gap-3 border-t border-line bg-panel px-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] pt-2.5">
        <p className="text-xs leading-tight text-muted">
          {nothingToSave ? "Enter at least one player's stats" : unknownEntered ? "Unknown player stats count in the totals but are not saved per player" : "Check the totals against the paper sheet"}
        </p>
        <button type="button" disabled={nothingToSave} onClick={() => { setSubmitError(null); setReviewOpen(true); }} className="min-h-12 flex-none rounded-2xl bg-maroon px-6 text-base font-bold text-white transition-transform duration-150 active:scale-[0.98] disabled:cursor-not-allowed disabled:bg-raise disabled:text-muted">
          Review
        </button>
      </footer>

      {/* Phone only: the stats sheet. On a laptop the docked panel does this job. */}
      {!desktop && (
        <Sheet open={selected !== null} onClose={() => setSelected(null)} label="Player stats">
          {steppers}
          <button type="button" className={BIG_BUTTON} onClick={() => setSelected(null)}>Done</button>
        </Sheet>
      )}

      <Sheet open={reviewOpen} onClose={() => setReviewOpen(false)} label="Review and submit">
        <h2 className="mb-1 text-lg font-bold">Review and submit</h2>
        <p className="mb-2 text-[13px] text-muted">{realPlayers.length} {realPlayers.length === 1 ? "player" : "players"} with stats. Check the team totals, then submit.</p>
        <TotalsGrid totals={totals} />
        {unknownEntered && <p className="mt-2 text-xs text-muted">Stats you entered for the Unknown player are in these totals but are not saved to the public box score.</p>}
        {submitError && <p role="alert" className="mt-3 text-sm text-red-500">{submitError}</p>}
        <button type="button" className={BIG_BUTTON} disabled={submitting} onClick={submit}>{submitting ? "Submitting..." : "Submit box score"}</button>
        <button type="button" className={GHOST_BUTTON} onClick={() => setReviewOpen(false)}>Keep editing</button>
      </Sheet>
    </Frame>
  );
}

/* ------------------------------------------------------------------ */
/* Small pieces                                                        */
/* ------------------------------------------------------------------ */

/** The dark frame, the same shape as the live screen's (header with a status pill, then the body). */
function Frame({ opponent, contributorName, pill, aside, children }: { opponent: string; contributorName: string; pill: { text: string; tone: "ok" | "wait" }; aside?: string; children: React.ReactNode }) {
  return (
    <div className="mx-auto flex h-dvh w-full max-w-[1180px] flex-col bg-bg text-fg lg:my-3 lg:h-[calc(100dvh-1.5rem)] lg:overflow-hidden lg:rounded-2xl lg:border lg:border-line">
      <header className="border-b border-line bg-panel/90 px-4 pb-2 pt-3">
        <div className="grid grid-cols-[44px_1fr_90px] items-center gap-1 lg:grid-cols-[70px_1fr_90px]">
          <Link href="/" aria-label="Back to home" className="-ml-2.5 flex h-11 w-11 items-center justify-center text-2xl">{"‹"}</Link>
          <h1 className="truncate text-left text-base font-bold tracking-tight lg:text-center">Belmont vs {opponent}</h1>
          <span role="status" className={cn("inline-flex min-h-[30px] items-center justify-center gap-1 justify-self-end whitespace-nowrap rounded-full px-2 text-[11px] font-bold before:h-1.5 before:w-1.5 before:flex-none before:rounded-full before:bg-current", pill.tone === "ok" ? "bg-[#0f2a1d] text-[#3ccf7f]" : "bg-[#33260c] text-[#f5b94a]")}>{pill.text}</span>
        </div>
        <div className="mt-0.5 flex justify-between text-[13px] text-muted">
          <span>Entering as {contributorName}</span>
          {aside && <span>{aside}</span>}
        </div>
      </header>
      {children}
    </div>
  );
}

/** Big team-total numbers (used in the Review sheet and the summary). */
function TotalsGrid({ totals }: { totals: { abbr: string; value: number }[] }) {
  return (
    <div className="mt-2.5 grid grid-cols-3 gap-2">
      {totals.map((t) => (
        <div key={t.abbr} className="rounded-xl bg-raise px-1.5 py-2.5 text-center">
          <b className="block text-2xl font-extrabold tabular-nums text-fg">{t.value}</b>
          <span className="text-xs font-bold text-muted">{t.abbr}</span>
        </div>
      ))}
    </div>
  );
}

/** One player tile. Small chips show what is entered, like "2G 1A" (first three non-zero columns). */
function Tile({ id, number, label, goalie, counts, sport, selected, onSelect, dashed }: { id: string; number: string; label: string; goalie?: boolean; counts: Counts | undefined; sport: LiveSport; selected: boolean; onSelect: (id: string) => void; dashed?: boolean }) {
  const chips = BOX_COLUMNS[sport]
    .map((c) => ({ abbr: c.abbr, value: c.value(counts ?? {}) }))
    .filter((c) => c.value > 0);
  const status = id === UNKNOWN ? "none" : cardStatus(sport, counts ?? {});
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={() => { buzz(); onSelect(id); }}
      className={cn(
        "relative flex min-h-[72px] flex-col items-center justify-center rounded-xl border-2 py-1 text-fg transition-[transform,border-color,background-color,box-shadow] duration-150 [touch-action:manipulation] active:scale-[0.97]",
        dashed && "border-dashed",
        selected ? "border-[#f08fb0] bg-[#2a1a24]" : goalie ? "border-[#1f4a4f] bg-[#10262b]" : "border-line bg-panel",
        status === "red" && "shadow-[0_0_0_2px_#c93a3a]",
        status === "yellow" && "shadow-[0_0_0_2px_#f5c542]",
      )}
    >
      {status !== "none" && <i aria-hidden="true" className={cn("absolute left-1 top-1 h-[9px] w-[7px] rounded-[2px]", status === "red" ? "bg-[#c93a3a]" : "bg-[#f5c542]")} />}
      {goalie && <i className="absolute right-[3px] top-[3px] rounded-[5px] bg-[#5fd0c4] px-1 text-[8px] font-extrabold not-italic leading-[1.4] text-[#0b1220]">GK</i>}
      <b className={cn("text-[22px] font-extrabold leading-[1.1]", selected ? "text-[#f08fb0]" : dashed && "text-muted")}>{number}</b>
      <span className="max-w-full truncate px-1 text-xs text-muted">{label}</span>
      {/* min-h keeps every tile the same height whether or not it has chips */}
      <span className="mt-0.5 flex min-h-[14px] flex-wrap justify-center gap-x-1 text-[10px] font-bold text-[#f08fb0]">
        {chips.slice(0, 3).map((c) => <span key={c.abbr}>{c.value}{c.abbr}</span>)}
        {chips.length > 3 && <span>+{chips.length - 3}</span>}
      </span>
    </button>
  );
}
