import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  BATCH_SIZE,
  FLUSH_DELAY_MS,
  MemoryStorage,
  OfflineQueue,
  type QueueOp,
} from "@/lib/entry/offline-queue";

/**
 * The offline queue, tested without a browser: a fake network, a fake clock, in-memory storage.
 * "Fake timers" means we control time in the test: advancing 2 seconds takes no real time.
 */
type Answer = (ops: QueueOp[]) => Response;
const ok = (ops: QueueOp[]) =>
  new Response(JSON.stringify({ results: ops.map((o) => ({ id: o.id, status: o.op === "add" ? "saved" : "removed" })) }), { status: 200 });

function makeNetwork(answer: Answer = ok) {
  const requests: QueueOp[][] = [];
  let respond: Answer = answer;
  const fetchFn = vi.fn(async (_url: unknown, init?: RequestInit) => {
    const { ops } = JSON.parse(String(init?.body)) as { ops: QueueOp[] };
    requests.push(ops);
    return respond(ops);
  }) as unknown as typeof fetch;
  return { fetchFn, requests, setAnswer: (a: Answer) => (respond = a) };
}

let counter = 0;
const add = (type = "goal"): QueueOp => ({ op: "add", id: `id-${++counter}`, athleteId: "a", type, x: null, y: null, occurredAt: "2026-09-20T12:00:00.000Z" });

async function makeQueue(net = makeNetwork(), storage = new MemoryStorage()) {
  const queue = new OfflineQueue({ gameId: "g1", contributorName: "JD", storage, fetchFn: net.fetchFn });
  await queue.start();
  return { queue, net, storage };
}
const tick = (ms: number) => vi.advanceTimersByTimeAsync(ms);

beforeEach(() => {
  vi.useFakeTimers();
  counter = 0;
});
afterEach(() => {
  vi.useRealTimers();
});

describe("sending", () => {
  it("saves the play first, then sends it in the background after a short wait", async () => {
    const { queue, net, storage } = await makeQueue();
    await queue.enqueue(add());
    expect(await storage.load()).toHaveLength(1); // already safe on the phone
    expect(net.requests).toHaveLength(0); // not sent yet
    await tick(FLUSH_DELAY_MS);
    expect(net.requests).toHaveLength(1);
    expect(queue.getSnapshot()).toMatchObject({ waiting: 0, status: "idle" });
    expect(await storage.load()).toHaveLength(0);
  });

  it("sends 120 plays as batches of 50, 50 and 20, in order", async () => {
    const { queue, net } = await makeQueue();
    const plays = Array.from({ length: 120 }, () => add());
    for (const p of plays) await queue.enqueue(p);
    await tick(FLUSH_DELAY_MS + 10);
    expect(net.requests.map((r) => r.length)).toEqual([BATCH_SIZE, BATCH_SIZE, 20]);
    expect(net.requests.flat().map((o) => o.id)).toEqual(plays.map((p) => p.id));
    expect(queue.getSnapshot().waiting).toBe(0);
  });

  it("does no work at all while nothing is waiting (no timer, no battery use)", async () => {
    const { queue } = await makeQueue();
    await queue.enqueue(add());
    await tick(FLUSH_DELAY_MS + 10);
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe("when things go wrong", () => {
  it("keeps every play when the network is down and retries with a growing delay", async () => {
    const net = makeNetwork();
    net.setAnswer(() => {
      throw new Error("offline");
    });
    const { queue } = await makeQueue(net);
    await queue.enqueue(add());
    await tick(FLUSH_DELAY_MS);
    expect(net.requests).toHaveLength(1);
    expect(queue.getSnapshot()).toMatchObject({ status: "waiting", waiting: 1 });
    await tick(FLUSH_DELAY_MS * 2 - 100); // the second try is not due yet (it waits 4 s)
    expect(net.requests).toHaveLength(1);
    await tick(200);
    expect(net.requests).toHaveLength(2);

    net.setAnswer(ok); // the signal comes back
    await tick(FLUSH_DELAY_MS * 4 + 100);
    expect(queue.getSnapshot()).toMatchObject({ status: "idle", waiting: 0 });
  });

  it("retries on a server error (500) and loses nothing", async () => {
    const net = makeNetwork(() => new Response("", { status: 500 }));
    const { queue } = await makeQueue(net);
    await queue.enqueue(add());
    await tick(FLUSH_DELAY_MS);
    expect(queue.getSnapshot()).toMatchObject({ status: "waiting", waiting: 1 });
    net.setAnswer(ok);
    await tick(FLUSH_DELAY_MS * 4 + 100);
    expect(queue.getSnapshot().waiting).toBe(0);
  });

  it("pauses on 401 (session ended), keeps everything, and resumes once the code is typed again", async () => {
    const net = makeNetwork(() => new Response("{}", { status: 401 }));
    const { queue } = await makeQueue(net);
    await queue.enqueue(add());
    await tick(FLUSH_DELAY_MS);
    expect(queue.getSnapshot()).toMatchObject({ status: "session_expired", waiting: 1 });
    await queue.enqueue(add()); // recording continues while paused
    await tick(60_000);
    expect(net.requests).toHaveLength(1); // nothing more is sent while paused

    net.setAnswer(ok);
    queue.resume();
    await tick(10);
    expect(net.requests.at(-1)).toHaveLength(2);
    expect(queue.getSnapshot()).toMatchObject({ status: "idle", waiting: 0 });
  });

  it("stops on 403 (code revoked) but keeps the plays on the phone", async () => {
    const net = makeNetwork(() => new Response("{}", { status: 403 }));
    const { queue } = await makeQueue(net);
    await queue.enqueue(add());
    await tick(FLUSH_DELAY_MS);
    expect(queue.getSnapshot()).toMatchObject({ status: "revoked", waiting: 1 });
    await tick(60_000);
    expect(net.requests).toHaveLength(1);
  });

  it("drops only the rejected play, reports it, and still clears the good ones", async () => {
    const net = makeNetwork((ops) =>
      new Response(
        JSON.stringify({ results: ops.map((o, i) => (i === 1 ? { id: o.id, status: "rejected", reason: "limit reached" } : { id: o.id, status: "saved" })) }),
        { status: 200 },
      ),
    );
    const { queue } = await makeQueue(net);
    for (const t of ["goal", "yellow", "assist"]) await queue.enqueue(add(t));
    await tick(FLUSH_DELAY_MS);
    const snap = queue.getSnapshot();
    expect(snap.waiting).toBe(0);
    expect(snap.rejected).toEqual([{ id: "id-2", type: "yellow", reason: "limit reached" }]);
    queue.dismissRejected();
    expect(queue.getSnapshot().rejected).toEqual([]);
  });
});

describe("undo", () => {
  it("cancels a play that was never sent, so nothing is sent at all", async () => {
    const { queue, net } = await makeQueue();
    const goal = add();
    await queue.enqueue(goal);
    await queue.enqueue({ op: "remove", id: goal.id });
    expect(queue.getSnapshot().waiting).toBe(0);
    await tick(FLUSH_DELAY_MS * 2);
    expect(net.requests).toHaveLength(0);
  });

  it("sends a remove for a play the server already has", async () => {
    const { queue, net } = await makeQueue();
    const goal = add();
    await queue.enqueue(goal);
    await tick(FLUSH_DELAY_MS);
    await queue.enqueue({ op: "remove", id: goal.id });
    await tick(FLUSH_DELAY_MS);
    expect(net.requests.at(-1)).toEqual([{ op: "remove", id: goal.id }]);
  });
});

describe("closing and reopening the page", () => {
  it("picks up plays that were still waiting and sends them", async () => {
    const storage = new MemoryStorage();
    const net1 = makeNetwork(() => new Response("", { status: 500 }));
    const first = await makeQueue(net1, storage);
    await first.queue.enqueue(add());
    await tick(FLUSH_DELAY_MS);
    first.queue.stop(); // the page closes

    const net2 = makeNetwork();
    const second = await makeQueue(net2, storage); // the page opens again
    await tick(10);
    expect(net2.requests).toHaveLength(1);
    expect(second.queue.getSnapshot().waiting).toBe(0);
  });

  it("says when the phone cannot keep the queue across a reload", async () => {
    const { queue } = await makeQueue();
    expect(queue.getSnapshot().persistent).toBe(false); // memory only: the screen shows a warning
  });
});
