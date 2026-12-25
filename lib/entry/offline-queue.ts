/**
 * The phone's offline queue: every tap is written here FIRST, then sent to the server in the
 * background. Taps are never lost when the signal drops or the phone locks.
 *
 *   tap -> enqueue() -> saved on the phone -> every 2 s, up to 50 operations -> server
 *
 * The server answers once per operation, so the queue can drop exactly the ones that are done.
 * This file has no React in it, so it can be tested without a browser. The screen watches it
 * through subscribe().
 *
 * Error handling (engineering finding 10: four different handlers, not one catch-all):
 *   network down / server error  keep everything, retry with a growing delay
 *   401 session ended            pause, keep everything, the screen asks for the code
 *   403 code revoked             stop, keep everything on the phone
 *   one bad play (rejected)      drop just that play and tell the screen, never stall the rest
 */

/** One thing the crew did: add a play, or undo one. */
export type QueueOp =
  | { op: "add"; id: string; athleteId: string | null; type: string; x: number | null; y: number | null; occurredAt: string }
  | { op: "remove"; id: string };

export type QueueStatus =
  | "idle" // nothing waiting
  | "sending" // a request is in flight
  | "waiting" // plays are queued; the next try is coming (also: offline)
  | "session_expired" // 401: the code must be typed again
  | "revoked" // 403: an admin revoked the code
  | "error"; // the server refused the request itself (should not happen)

/** A play the server would not accept, kept so the screen can say "1 play couldn't be saved". */
export interface RejectedPlay {
  id: string;
  type: string;
  reason: string;
}

export interface QueueSnapshot {
  status: QueueStatus;
  /** How many operations are still on the phone waiting to be sent. */
  waiting: number;
  rejected: RejectedPlay[];
  /** False when the phone cannot keep the queue across a reload (private browsing, storage blocked). */
  persistent: boolean;
  /** Plays still on the phone (not confirmed by the server yet): the screen shows these as "Queued". */
  pendingAddIds: string[];
  /** Undos still on the phone: the screen hides these plays right away. */
  pendingRemoveIds: string[];
}

/** Where the queue is kept between page loads. Two flavors: IndexedDB (real) and memory (fallback). */
export interface QueueStorage {
  readonly persistent: boolean;
  load(): Promise<QueueOp[]>;
  save(ops: QueueOp[]): Promise<void>;
}

export const BATCH_SIZE = 50;
export const FLUSH_DELAY_MS = 2000;
const MAX_BACKOFF_MS = 30_000;

export interface OfflineQueueOptions {
  gameId: string;
  contributorName: string;
  storage: QueueStorage;
  /** Injected so tests can pretend to be the network. Defaults to the browser's fetch. */
  fetchFn?: typeof fetch;
}

/** The server's per-operation answer. */
type ServerResult = { id: string; status: "saved" | "duplicate" | "removed" } | { id: string; status: "rejected"; reason: string };

export class OfflineQueue {
  private ops: QueueOp[] = [];
  private rejected: RejectedPlay[] = [];
  private status: QueueStatus = "idle";
  private timer: ReturnType<typeof setTimeout> | null = null;
  private failures = 0; // consecutive failed tries, used to back off
  private busy = false;
  private listeners = new Set<() => void>();
  private snapshot: QueueSnapshot;
  private readonly fetchFn: typeof fetch;

  constructor(private readonly options: OfflineQueueOptions) {
    this.fetchFn = options.fetchFn ?? ((...args) => fetch(...args));
    this.snapshot = this.makeSnapshot();
  }

  /** Loads whatever was waiting when the page was last closed, then starts sending it. Call once. */
  async start(): Promise<void> {
    this.ops = await this.options.storage.load();
    this.changed();
    if (this.ops.length > 0) this.schedule(0);
  }

  /** Stops the timer (when the screen closes). The queue stays saved. */
  stop(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }

  /** Adds an operation. It is saved on the phone before anything else happens. */
  async enqueue(op: QueueOp): Promise<void> {
    if (op.op === "remove") {
      // Undoing a play that was never sent: just forget both, there is nothing to tell the server.
      const unsentAt = this.ops.findIndex((o) => o.op === "add" && o.id === op.id);
      if (unsentAt >= 0 && !this.isInFlight(op.id)) {
        this.ops.splice(unsentAt, 1);
        await this.persist();
        this.changed();
        return;
      }
    }
    this.ops.push(op);
    await this.persist();
    this.changed();
    if (this.status !== "session_expired" && this.status !== "revoked") this.schedule(FLUSH_DELAY_MS);
  }

  /** The crew typed the code again: try sending right away. */
  resume(): void {
    this.failures = 0;
    this.status = this.ops.length > 0 ? "waiting" : "idle";
    this.changed();
    this.schedule(0);
  }

  /** The screen calls this when the phone comes back online, so it does not wait for the back-off timer. */
  retryNow(): void {
    if (this.status === "session_expired" || this.status === "revoked") return;
    this.failures = 0;
    this.schedule(0);
  }

  dismissRejected(): void {
    this.rejected = [];
    this.changed();
  }

  /** For useSyncExternalStore: the screen re-draws when this changes. */
  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };
  getSnapshot = (): QueueSnapshot => this.snapshot;

  // --- internals ---

  private inFlightIds = new Set<string>();
  private isInFlight(id: string) {
    return this.inFlightIds.has(id);
  }

  private schedule(delay: number) {
    if (this.timer) clearTimeout(this.timer);
    // No timer when nothing is waiting: the phone does no work and uses no battery while idle.
    if (this.ops.length === 0) {
      this.timer = null;
      return;
    }
    this.timer = setTimeout(() => void this.flush(), delay);
  }

  private async flush(): Promise<void> {
    this.timer = null;
    if (this.busy || this.ops.length === 0) return;
    if (this.status === "session_expired" || this.status === "revoked") return;
    this.busy = true;
    const batch = this.ops.slice(0, BATCH_SIZE);
    this.inFlightIds = new Set(batch.map((o) => o.id));
    this.status = "sending";
    this.changed();

    try {
      const response = await this.fetchFn(`/api/entry/${this.options.gameId}/events`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ contributorName: this.options.contributorName, ops: batch }),
        credentials: "same-origin",
      });

      if (response.status === 401) return this.pause("session_expired");
      if (response.status === 403) return this.pause("revoked");
      if (response.status >= 500 || response.status === 429) throw new Error(`server ${response.status}`);
      if (!response.ok) return this.pause("error"); // 400/413: our request itself is wrong; retrying cannot help

      const { results } = (await response.json()) as { results: ServerResult[] };
      const answered = new Set(results.map((r) => r.id));
      for (const r of results) {
        if (r.status === "rejected") {
          const original = batch.find((o) => o.id === r.id);
          this.rejected.push({ id: r.id, type: original && original.op === "add" ? original.type : "play", reason: r.reason });
        }
      }
      // Drop every operation the server answered (saved, duplicate, removed OR rejected). Keep the rest.
      this.ops = this.ops.filter((o) => !answered.has(o.id) || !batch.includes(o));
      this.failures = 0;
      await this.persist();
      this.status = this.ops.length > 0 ? "waiting" : "idle";
      this.changed();
      if (this.ops.length > 0) this.schedule(0); // more waiting: go again at once
    } catch {
      // Network down or server trouble: keep everything, try again later, waiting longer each time.
      this.failures += 1;
      this.status = "waiting";
      this.changed();
      this.schedule(Math.min(MAX_BACKOFF_MS, FLUSH_DELAY_MS * 2 ** this.failures));
    } finally {
      this.busy = false;
      this.inFlightIds = new Set();
    }
  }

  private pause(status: "session_expired" | "revoked" | "error") {
    this.status = status;
    this.changed();
  }

  private async persist() {
    try {
      await this.options.storage.save(this.ops);
    } catch {
      // Storage failed mid-game: the queue still works from memory, but it will not survive a reload.
    }
  }

  private makeSnapshot(): QueueSnapshot {
    return {
      status: this.status,
      waiting: this.ops.length,
      rejected: [...this.rejected],
      persistent: this.options.storage.persistent,
      pendingAddIds: this.ops.filter((o) => o.op === "add").map((o) => o.id),
      pendingRemoveIds: this.ops.filter((o) => o.op === "remove").map((o) => o.id),
    };
  }

  private changed() {
    this.snapshot = this.makeSnapshot(); // a NEW object each time, so React notices the change
    for (const l of this.listeners) l();
  }
}

/** Fallback when the browser will not give us storage: works, but forgets everything on reload. */
export class MemoryStorage implements QueueStorage {
  readonly persistent = false;
  private ops: QueueOp[] = [];
  async load() {
    return this.ops;
  }
  async save(ops: QueueOp[]) {
    this.ops = [...ops];
  }
}

/** The real thing: IndexedDB (a small database inside the browser that survives reloads and locked phones). */
export class IndexedDbStorage implements QueueStorage {
  readonly persistent = true;
  private constructor(private readonly db: IDBDatabase, private readonly key: string) {}

  static async open(gameId: string): Promise<IndexedDbStorage> {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open("varsity-live-queue", 1);
      request.onupgradeneeded = () => request.result.createObjectStore("queues");
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    return new IndexedDbStorage(db, gameId);
  }

  load(): Promise<QueueOp[]> {
    return new Promise((resolve, reject) => {
      const request = this.db.transaction("queues").objectStore("queues").get(this.key);
      request.onsuccess = () => resolve((request.result as QueueOp[] | undefined) ?? []);
      request.onerror = () => reject(request.error);
    });
  }

  save(ops: QueueOp[]): Promise<void> {
    return new Promise((resolve, reject) => {
      const tx = this.db.transaction("queues", "readwrite");
      tx.objectStore("queues").put(ops, this.key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }
}

/** Opens IndexedDB if the browser allows it, otherwise falls back to memory (and the screen shows a warning). */
export async function openQueueStorage(gameId: string): Promise<QueueStorage> {
  try {
    if (typeof indexedDB === "undefined") throw new Error("no IndexedDB");
    return await IndexedDbStorage.open(gameId);
  } catch {
    return new MemoryStorage();
  }
}
