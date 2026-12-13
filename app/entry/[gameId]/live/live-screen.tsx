"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { atLimit, findAction, type LiveSport } from "@/config/live-actions";
import type { EntryPageAthlete } from "@/lib/db/entry-page-data";
import { BOX_COLUMNS, cardStatusFor, countsFor } from "@/lib/entry/live-model";
import { BoxScoreView } from "./box-score-view";
import { PlaysView } from "./plays-view";
import { ShotPlacer } from "./shot-placer";
import { ShotsView } from "./shots-view";
import { ActionPad, displayNumber, PlayerGrid, type Selected } from "./track-view";
import { BIG_BUTTON, buzz, cn, GHOST_BUTTON, Sheet } from "./ui";
import { useLiveGame } from "./use-live-game";

type View = "track" | "map" | "plays" | "box";
type Stage = "checking" | "pin" | "name" | "live" | "revoked";
const NAME_KEY = "varsity_live_name";

interface Props {
  gameId: string;
  sport: LiveSport;
  opponent: string;
  roster: EntryPageAthlete[];
}

/** Is the phone online? (Only a hint: the queue works the same either way.) */
function useOnline() {
  const [online, setOnline] = useState(true);
  useEffect(() => {
    setOnline(navigator.onLine);
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    return () => {
      window.removeEventListener("online", on);
      window.removeEventListener("offline", off);
    };
  }, []);
  return online;
}

/**
 * Live tracking, step 1: get in. The crew types the game's access code ONCE (the server then sets a
 * cookie), plus their name or initials. After that the screen below takes over.
 */
export function LiveScreen(props: Props) {
  const [stage, setStage] = useState<Stage>("checking");
  const [name, setName] = useState("");
  const [pin, setPin] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setName(localStorage.getItem(NAME_KEY) ?? "");
    // Is there already a valid session cookie (for example after a page reload)?
    fetch(`/api/entry/${props.gameId}/events`, { credentials: "same-origin" })
      .then((res) => setStage(res.ok ? "name" : res.status === 403 ? "revoked" : "pin"))
      .catch(() => setStage("name")); // no signal: assume the cookie is fine; the queue finds out later
  }, [props.gameId]);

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
        if (!res.ok) throw new Error(((await res.json().catch(() => null)) as { message?: string } | null)?.message ?? "That code did not work");
      }
      localStorage.setItem(NAME_KEY, name.trim());
      setName(name.trim());
      setStage("live");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong");
    } finally {
      setBusy(false);
    }
  }

  if (stage === "live") return <LiveGame {...props} contributorName={name} />;

  const field = "min-h-12 w-full rounded-xl border border-line bg-bg px-4 text-lg outline-none focus:border-maroon";
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-4 p-4">
      <div className="rounded-2xl border border-line bg-panel p-6 shadow-sm">
        <h1 className="text-xl font-bold">Track stats vs. {props.opponent}</h1>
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
            {error && (
              <p role="alert" className="text-sm text-red-500">
                {error}
              </p>
            )}
            <button type="submit" disabled={busy} className={BIG_BUTTON}>
              {busy ? "Checking..." : "Start tracking"}
            </button>
          </form>
        )}
      </div>
      <Link href={`/entry/${props.gameId}?form=classic`} className="text-center text-sm text-muted underline">
        Use the post-game form instead
      </Link>
    </main>
  );
}

/** Live tracking, step 2: the screen used during the game. */
function LiveGame({ gameId, sport, opponent, roster, contributorName }: Props & { contributorName: string }) {
  const game = useLiveGame({ gameId, contributorName });
  const online = useOnline();
  const [view, setView] = useState<View>("track");
  const [selected, setSelected] = useState<Selected>(null);
  const [placing, setPlacing] = useState<{ key: string; athleteId: string | null } | null>(null);
  const [placerKey, setPlacerKey] = useState(0);
  const [reviewOpen, setReviewOpen] = useState(false);
  const [code, setCode] = useState("");
  const [publishing, setPublishing] = useState(false);

  // On a laptop, Track is always on the left, so the right panel starts on Plays.
  useEffect(() => {
    const lg = window.matchMedia("(min-width: 1024px)");
    const fix = () => lg.matches && setView((v) => (v === "track" ? "plays" : v));
    fix();
    lg.addEventListener("change", fix);
    return () => lg.removeEventListener("change", fix);
  }, []);

  const byId = useMemo(() => new Map(roster.map((a) => [a.id, a])), [roster]);
  const numberFor = useCallback((id: string | null) => (id === null ? "?" : displayNumber(byId.get(id)!)), [byId]);
  const surnameFor = useCallback((id: string | null) => (id === null ? "Player not known" : byId.get(id)!.lastName), [byId]);
  const nameFor = useCallback((id: string | null) => (id === null ? "Unknown player" : `#${numberFor(id)} ${surnameFor(id)}`), [numberFor, surnameFor]);
  const labelFor = useCallback((type: string) => findAction(sport, type)?.label ?? type, [sport]);

  const { plays, snapshot, session, record, undo } = game;
  const athleteOf = (s: Selected) => (s === "?" ? null : s);
  const waiting = snapshot.waiting;
  const published = game.finishedAt !== null && game.lateCount === 0;
  const lastPlay = plays[plays.length - 1];

  const flash = (message: string) => toast(message, { duration: 1400 });

  function onAction(key: string) {
    if (selected === null) return flash("Pick a player first");
    const action = findAction(sport, key)!;
    const athleteId = athleteOf(selected);
    if (athleteId !== null && atLimit(sport, countsFor(plays, athleteId), key)) return flash(`${nameFor(athleteId)} is at the limit for ${action.label}`);
    buzz();
    if (action.asksLocation) {
      setPlacerKey((n) => n + 1);
      setPlacing({ key, athleteId });
      return;
    }
    record(key, athleteId);
    flash(`${nameFor(athleteId)} ${action.label} recorded`);
  }

  function onPlacerSave(location: { x: number; y: number } | null) {
    if (!placing) return;
    record(placing.key, placing.athleteId, location ?? undefined);
    flash(`${nameFor(placing.athleteId)} ${labelFor(placing.key)} ${location ? "saved" : "saved, no location"}`);
    setPlacing(null);
  }

  async function publish() {
    setPublishing(true);
    const problem = await game.finish();
    setPublishing(false);
    flash(problem ?? "Box score published");
  }

  // The pill: Saved / Offline / "N queued" / "Sign in"
  const pill =
    waiting > 0 ? { text: `${waiting > 9 ? "9+" : waiting} queued`, tone: "wait" } : session !== "ok" ? { text: "Sign in", tone: "wait" } : !online ? { text: "Offline", tone: "off" } : { text: "Saved", tone: "ok" };

  // Team totals for the review sheet: real players only (the published rows leave Unknown out).
  const totals = BOX_COLUMNS[sport].slice(0, 6).map((c) => ({ abbr: c.abbr, value: roster.reduce((sum, a) => sum + c.value(countsFor(plays, a.id)), 0) }));
  const unknownPlays = plays.filter((p) => p.athleteId === null).length;

  const tab = (v: View, label: string, extra = "") => (
    <button
      key={v}
      type="button"
      role="tab"
      aria-selected={view === v}
      onClick={() => setView(v)}
      className={cn("min-h-11 rounded-[10px] text-sm font-bold transition-colors duration-150", view === v ? "bg-raise text-fg" : "text-muted [@media(hover:hover)_and_(pointer:fine)]:hover:bg-raise", extra)}
    >
      {label}
      {v === "plays" && <i className="ml-1 rounded-full bg-track px-1.5 py-px text-xs not-italic">{plays.length}</i>}
    </button>
  );

  const rightPanel = (view === "track" ? "plays" : view) as Exclude<View, "track">;
  const recordingFor = selected === null ? null : nameFor(athleteOf(selected));
  const status = selected && selected !== "?" ? cardStatusFor(sport, plays, selected) : "none";

  // Desktop (lg: = 1024px and wider): the framed screen is exactly the window height minus its
  // 0.75rem (12px) margin above and below (my-3), so frame + margins = one full screen and the page
  // never scrolls. Before, it stopped growing at 740px tall, which left empty space on big monitors.
  // Inside, the player grid and the right-hand panel each scroll on their own (overflow-y-auto).
  return (
    <div
      className="mx-auto flex h-dvh w-full max-w-[1180px] flex-col bg-bg text-fg lg:my-3 lg:h-[calc(100dvh-1.5rem)] lg:overflow-hidden lg:rounded-2xl lg:border lg:border-line"
      // clicking empty space clears the selected player
      onClick={(e) => {
        if (selected !== null && !(e.target as Element).closest("button, a, input, svg, table, [role=dialog], [role=tablist]")) setSelected(null);
      }}
    >
      {/* 1st: "Did it save?" */}
      <header className="border-b border-line bg-panel/90 px-4 pb-2 pt-3 backdrop-blur-xl">
        <div className="grid grid-cols-[44px_1fr_70px] items-center gap-1 lg:grid-cols-[70px_1fr_70px]">
          <Link href="/" aria-label="Back to home" className="-ml-2.5 flex h-11 w-11 items-center justify-center text-2xl">
            {"‹"}
          </Link>
          <h1 className="truncate text-left text-base font-bold tracking-tight lg:text-center">Belmont vs {opponent}</h1>
          <span
            role="status"
            className={cn(
              "inline-flex min-h-[30px] w-[70px] items-center justify-center gap-1 justify-self-end overflow-hidden text-ellipsis whitespace-nowrap rounded-full px-[5px] text-[11px] font-bold transition-colors duration-200 before:h-1.5 before:w-1.5 before:flex-none before:rounded-full before:bg-current",
              pill.tone === "ok" && "bg-[#0f2a1d] text-[#3ccf7f]",
              pill.tone === "wait" && "bg-[#33260c] text-[#f5b94a]",
              pill.tone === "off" && "bg-line text-muted",
            )}
          >
            {pill.text}
          </span>
        </div>
        <div className="mt-0.5 flex justify-between text-[13px] text-muted">
          <span>Recording as {contributorName}</span>
          <span>{plays.length} {plays.length === 1 ? "play" : "plays"}</span>
        </div>

        {session === "expired" && (
          <form
            className="mt-2 flex flex-wrap items-center gap-2.5 rounded-xl border border-[#5a4210] bg-[#33260c] p-2.5 text-[13px]"
            onSubmit={async (e) => {
              e.preventDefault();
              const problem = await game.startSession(code);
              flash(problem ?? "Signed in. Sending your plays.");
              if (!problem) setCode("");
            }}
          >
            <div className="min-w-[150px] flex-1 leading-snug text-[#e8c98a]">
              <b className="block text-sm text-[#ffd58a]">Session ended</b>
              Enter the access code to send your {waiting} {waiting === 1 ? "play" : "plays"}. You can keep recording.
            </div>
            <div className="flex min-w-[190px] flex-1 gap-1.5">
              <input value={code} onChange={(e) => setCode(e.target.value)} inputMode="numeric" maxLength={6} autoComplete="off" aria-label="Access code" placeholder="Access code" className="min-h-11 min-w-0 flex-1 rounded-[10px] border-[1.5px] border-track bg-bg px-3 text-base tracking-[0.2em] text-fg" />
              <button type="submit" className="min-h-11 rounded-[10px] bg-[#f5b94a] px-3.5 font-extrabold text-[#1a1400]">Send</button>
            </div>
          </form>
        )}
        {session === "revoked" && (
          <div className="mt-2 rounded-xl border border-[#5a4210] bg-[#33260c] p-2.5 text-[13px] leading-snug text-[#e8c98a]">
            <b className="block text-sm text-[#ffd58a]">Access code was revoked</b>
            Ask an admin for a new code. Your {waiting} {waiting === 1 ? "play is" : "plays are"} safe on this phone.
          </div>
        )}
        {snapshot.rejected.length > 0 && (
          <div role="alert" className="mt-2 flex items-center justify-between gap-2 rounded-xl border border-[#5a4210] bg-[#33260c] p-2.5 text-[13px] text-[#e8c98a]">
            <span>{snapshot.rejected.length} {snapshot.rejected.length === 1 ? "play" : "plays"} couldn&apos;t be saved ({snapshot.rejected[0]!.reason}).</span>
            <button type="button" onClick={game.dismissRejected} className="min-h-11 rounded-[10px] border border-track px-3 font-bold text-fg">Dismiss</button>
          </div>
        )}
        {!snapshot.persistent && <p className="mt-2 text-[12px] text-[#f5b94a]">This browser cannot save plays if you close the page, so keep it open until they show Saved.</p>}

        <div role="tablist" aria-label="Views" className={cn("mt-2 grid gap-1", "grid-cols-4 lg:grid-cols-3")}>
          {tab("track", "Track", "lg:hidden")}
          {tab("map", "Shots")}
          {tab("plays", "Plays")}
          {tab("box", "Box score")}
        </div>
      </header>

      {/* The two halves. Phone: one at a time. Laptop: players on the left, plays/shots/box score on the right. */}
      <div className="flex min-h-0 flex-1 flex-col lg:grid lg:grid-cols-[1fr_470px] lg:grid-rows-[1fr_auto] lg:[grid-template-areas:'players_side'_'dock_side']">
        <section aria-label="Players" className={cn("min-h-0 overflow-y-auto p-3 lg:[grid-area:players]", view === "track" ? "block flex-1" : "hidden lg:block")}>
          <PlayerGrid sport={sport} roster={roster} plays={plays} selected={selected} onSelect={setSelected} />
        </section>

        <section aria-label="Game views" className={cn("min-h-0 flex-1 overflow-y-auto border-line p-3 lg:block lg:border-l lg:[grid-area:side]", view === "track" ? "hidden" : "block")}>
          {rightPanel === "map" && <ShotsView sport={sport} plays={plays} numberFor={numberFor} nameFor={nameFor} labelFor={labelFor} onRemove={(id) => { undo(id); flash("Play removed"); }} />}
          {rightPanel === "plays" && <PlaysView sport={sport} plays={plays} queuedIds={game.pendingAddIds} numberFor={numberFor} surnameFor={surnameFor} labelFor={labelFor} onRemove={(id) => { undo(id); flash("Play removed"); }} />}
          {rightPanel === "box" && (
            <BoxScoreView
              sport={sport}
              roster={roster}
              plays={plays}
              onAdd={(type, athleteId) => record(type, athleteId)}
              onRemoveLatest={(type, athleteId) => {
                const latest = [...plays].reverse().find((p) => p.type === type && p.athleteId === athleteId);
                if (latest) undo(latest.id);
              }}
            />
          )}
        </section>

        {/* 3rd: "What?" The action pad lives with Track on a phone and is always there on a laptop. */}
        <footer className="border-t border-line bg-panel px-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] pt-2.5 lg:[grid-area:dock]">
          <div className={cn(view === "track" ? "block" : "hidden lg:block")}>
            <p className="mx-0.5 mb-2 min-h-[22px] text-sm font-semibold text-muted">
              {recordingFor === null ? "Pick a player" : (
                <>
                  Recording for <strong className="text-[#f08fb0]">{recordingFor}</strong>
                  {selected && selected !== "?" && byId.get(selected)?.isGoalie && sport !== "basketball" && <span className="ml-1 rounded-md bg-[#5fd0c4] px-1.5 py-px align-[1px] text-[10px] font-extrabold text-[#0b1220]">GK</span>}
                  {status !== "none" && <span className={cn("ml-1 rounded-md px-1.5 py-px align-[1px] text-[10px] font-extrabold", status === "red" ? "bg-[#c93a3a] text-white" : "bg-[#f5c542] text-[#1a1400]")}>{status === "red" ? "Ejected" : "Yellow card"}</span>}
                </>
              )}
            </p>
            <ActionPad sport={sport} plays={plays} selected={selected} onAction={onAction} />
          </div>
          <div className="mt-2.5 grid grid-cols-[1fr_auto] items-start gap-2">
            <button
              type="button"
              disabled={!lastPlay}
              onClick={() => {
                if (!lastPlay) return;
                undo(lastPlay.id);
                flash(`Removed ${nameFor(lastPlay.athleteId)} ${labelFor(lastPlay.type)}`);
              }}
              className="min-h-12 truncate rounded-2xl border-[1.5px] border-[#7ea6e6] px-3.5 text-left font-bold text-[#7ea6e6] transition-transform duration-150 active:scale-[0.98] disabled:border-line disabled:text-[#5f6a82]"
            >
              {lastPlay ? `Undo: ${nameFor(lastPlay.athleteId)} ${labelFor(lastPlay.type)}` : "Nothing to undo"}
            </button>
            <div className="flex max-w-[150px] flex-col items-end gap-1">
              <button
                type="button"
                disabled={waiting > 0 || plays.length === 0}
                onClick={() => setReviewOpen(true)}
                className={cn("min-h-12 rounded-2xl border-[1.5px] bg-transparent px-4 font-bold transition-transform duration-150 active:scale-[0.98] disabled:cursor-not-allowed disabled:border-line disabled:text-[#5f6a82]", published ? "border-[#3ccf7f] text-[#3ccf7f]" : "border-fg text-fg")}
              >
                {published ? "Published" : "Finish game"}
              </button>
              <span className="text-right text-xs leading-tight text-[#f5b94a]">
                {waiting > 0 ? `${waiting} ${waiting === 1 ? "play" : "plays"} still syncing` : plays.length === 0 ? "No plays yet" : game.finishedAt && game.lateCount > 0 ? `${game.lateCount} new ${game.lateCount === 1 ? "tap" : "taps"} since publish` : ""}
              </span>
            </div>
          </div>
        </footer>
      </div>

      {/* The shot placer opens by itself when a shot button is pressed. */}
      <ShotPlacer key={placerKey} open={placing !== null} sport={sport} title={placing ? `${labelFor(placing.key)} by ${nameFor(placing.athleteId)}` : ""} onSave={onPlacerSave} onCancel={() => setPlacing(null)} />

      {/* Review and publish */}
      <Sheet open={reviewOpen} onClose={() => setReviewOpen(false)} label="Review and publish">
        <h2 className="mb-1 text-lg font-bold">{published ? "Published" : game.finishedAt ? "Publish again" : "Review and publish"}</h2>
        <p className="mb-2 text-[13px] text-muted">
          {published ? `Fans can see this box score now. ${plays.length} plays.` : `${plays.length} plays, all saved. Check the team totals, then publish.`}
          {!published && game.finishedAt && game.lateCount > 0 && ` ${game.lateCount} new ${game.lateCount === 1 ? "tap has" : "taps have"} come in since you last published.`}
        </p>
        <div className="mb-1 mt-2.5 grid grid-cols-3 gap-2">
          {totals.map((t) => (
            <div key={t.abbr} className="rounded-xl bg-raise px-1.5 py-2.5 text-center">
              <b className="block text-2xl font-extrabold tabular-nums">{t.value}</b>
              <span className="text-xs font-bold text-muted">{t.abbr}</span>
            </div>
          ))}
        </div>
        {unknownPlays > 0 && <p className="mt-2 text-xs text-muted">{unknownPlays} {unknownPlays === 1 ? "play" : "plays"} by an unknown player stay in the play list but are not part of the published totals.</p>}
        {published ? (
          <>
            <Link href={`/box-score/${gameId}`} className={cn(GHOST_BUTTON, "flex items-center justify-center")}>View public box score</Link>
            <button type="button" className={BIG_BUTTON} onClick={() => setReviewOpen(false)}>Keep tracking</button>
          </>
        ) : (
          <>
            <button type="button" className={BIG_BUTTON} disabled={publishing} onClick={publish}>{publishing ? "Publishing..." : "Publish box score"}</button>
            <button type="button" className={GHOST_BUTTON} onClick={() => setReviewOpen(false)}>Keep tracking</button>
          </>
        )}
      </Sheet>
    </div>
  );
}

