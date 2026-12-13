"use client";

/**
 * The live screen's brain. It connects three things:
 *   - the OFFLINE QUEUE on the phone (every tap is saved there first),
 *   - the SERVER (the plays other phones sent, and publishing),
 *   - the SCREEN (what to show right now).
 *
 * What the screen shows as "the plays" is:
 *   plays the server has  +  plays recorded on this phone  -  plays that were undone
 * so a tap appears instantly, even with no signal.
 */
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { OfflineQueue, openQueueStorage, type QueueSnapshot } from "@/lib/entry/offline-queue";
import type { Play } from "@/lib/entry/live-model";

export type SessionState = "ok" | "expired" | "revoked";

const EMPTY: QueueSnapshot = { status: "idle", waiting: 0, rejected: [], persistent: true, pendingAddIds: [], pendingRemoveIds: [] };

export function useLiveGame({ gameId, contributorName }: { gameId: string; contributorName: string }) {
  const queueRef = useRef<OfflineQueue | null>(null);
  const [ready, setReady] = useState(false);
  const [serverPlays, setServerPlays] = useState<Play[]>([]);
  const [localAdds, setLocalAdds] = useState<Map<string, Play>>(new Map()); // plays made on this phone
  const [removed, setRemoved] = useState<Set<string>>(new Set()); // plays undone on this phone
  const [serverSession, setServerSession] = useState<SessionState>("ok");
  const [finishedAt, setFinishedAt] = useState<string | null>(null);
  const [lateCount, setLateCount] = useState(0);

  // Open the saved queue (IndexedDB) and start sending whatever was waiting.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const storage = await openQueueStorage(gameId);
      if (cancelled) return;
      const queue = new OfflineQueue({ gameId, contributorName, storage });
      queueRef.current = queue;
      await queue.start();
      if (!cancelled) setReady(true);
    })();
    const online = () => queueRef.current?.retryNow(); // signal is back: do not wait for the back-off timer
    window.addEventListener("online", online);
    return () => {
      cancelled = true;
      window.removeEventListener("online", online);
      queueRef.current?.stop();
      queueRef.current = null;
    };
  }, [gameId, contributorName]);

  // Watch the queue (React re-draws when it changes).
  const subscribe = useCallback((cb: () => void) => queueRef.current?.subscribe(cb) ?? (() => {}), [ready]); // eslint-disable-line react-hooks/exhaustive-deps
  const snapshot = useSyncExternalStore(subscribe, () => queueRef.current?.getSnapshot() ?? EMPTY, () => EMPTY);

  /** Asks the server for the plays so far (including other phones') and the late-tap count. */
  const refresh = useCallback(async () => {
    try {
      const res = await fetch(`/api/entry/${gameId}/events`, { credentials: "same-origin" });
      if (res.status === 401) return setServerSession("expired");
      if (res.status === 403) return setServerSession("revoked");
      if (!res.ok) return;
      const body = (await res.json()) as { events: Play[]; finishedAt: string | null; lateCount: number };
      setServerSession("ok");
      setServerPlays(body.events);
      setFinishedAt(body.finishedAt);
      setLateCount(body.lateCount);
      // Plays the server now has no longer need the local copy; plays still waiting stay.
      const pending = new Set(queueRef.current?.getSnapshot().pendingAddIds ?? []);
      setLocalAdds((old) => new Map([...old].filter(([id]) => pending.has(id))));
      setRemoved((old) => new Set([...old].filter((id) => body.events.some((e) => e.id === id))));
    } catch {
      // Offline: keep showing what we have.
    }
  }, [gameId]);

  useEffect(() => {
    if (!ready) return;
    void refresh();
    const timer = setInterval(() => document.visibilityState === "visible" && navigator.onLine && void refresh(), 15_000);
    return () => clearInterval(timer);
  }, [ready, refresh]);

  // After the queue has emptied, pull the server's version so everything is in step.
  const wasWaiting = useRef(false);
  useEffect(() => {
    if (snapshot.waiting > 0) wasWaiting.current = true;
    else if (wasWaiting.current) {
      wasWaiting.current = false;
      void refresh();
    }
  }, [snapshot.waiting, refresh]);

  const plays = useMemo(() => {
    const byId = new Map<string, Play>();
    for (const p of serverPlays) byId.set(p.id, p);
    for (const [id, p] of localAdds) byId.set(id, p);
    const hidden = new Set([...removed, ...snapshot.pendingRemoveIds]);
    return [...byId.values()].filter((p) => !hidden.has(p.id)).sort((a, b) => a.occurredAt.localeCompare(b.occurredAt));
  }, [serverPlays, localAdds, removed, snapshot.pendingRemoveIds]);

  const record = useCallback(
    (type: string, athleteId: string | null, location?: { x: number; y: number }): Play => {
      const play: Play = {
        id: crypto.randomUUID(), // made here, so a retry can never double-count it
        athleteId,
        type,
        x: location?.x ?? null,
        y: location?.y ?? null,
        occurredAt: new Date().toISOString(),
        contributorName,
      };
      setLocalAdds((m) => new Map(m).set(play.id, play));
      void queueRef.current?.enqueue({ op: "add", id: play.id, athleteId, type, x: play.x, y: play.y, occurredAt: play.occurredAt });
      return play;
    },
    [contributorName],
  );

  const undo = useCallback((id: string) => {
    setRemoved((s) => new Set(s).add(id));
    setLocalAdds((m) => {
      const next = new Map(m);
      next.delete(id);
      return next;
    });
    void queueRef.current?.enqueue({ op: "remove", id });
  }, []);

  /** Types the PIN again (after the session ended). On success the queue starts sending again. */
  const startSession = useCallback(
    async (pin: string): Promise<string | null> => {
      const res = await fetch(`/api/entry/${gameId}/session`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pin }),
        credentials: "same-origin",
      });
      if (!res.ok) return ((await res.json().catch(() => null)) as { message?: string } | null)?.message ?? "That code did not work";
      setServerSession("ok");
      queueRef.current?.resume();
      return null;
    },
    [gameId],
  );

  /** Publishes the box score. Returns an error message, or null on success. */
  const finish = useCallback(async (): Promise<string | null> => {
    const res = await fetch(`/api/entry/${gameId}/finish`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ contributorName }),
      credentials: "same-origin",
    });
    if (!res.ok) return ((await res.json().catch(() => null)) as { message?: string } | null)?.message ?? "Could not publish";
    await refresh();
    return null;
  }, [contributorName, gameId, refresh]);

  const session: SessionState = snapshot.status === "revoked" || serverSession === "revoked" ? "revoked" : snapshot.status === "session_expired" || serverSession === "expired" ? "expired" : "ok";

  return { ready, plays, snapshot, session, finishedAt, lateCount, pendingAddIds: new Set(snapshot.pendingAddIds), record, undo, startSession, finish, refresh, dismissRejected: () => queueRef.current?.dismissRejected() };
}
