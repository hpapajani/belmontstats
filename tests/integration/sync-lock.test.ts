import { beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db/client";
import { syncStatus } from "@/schema";
import {
  acquireLock,
  getSyncHealth,
  recordSuccess,
  releaseLock,
} from "@/lib/scraper/sync-lock";
import { SyncInProgressError } from "@/lib/errors";
import { eq } from "drizzle-orm";

/** T045 (US8, FR-046, research.md #1): the atomic lock correctly serializes two concurrent callers. */
describe("sync-lock", () => {
  beforeEach(async () => {
    await db.delete(syncStatus);
    await db
      .insert(syncStatus)
      .values([{ source: "athleticnet" }]);
  });

  it("one of two concurrent acquireLock calls succeeds, the other is rejected", async () => {
    const results = await Promise.allSettled([
      acquireLock("athleticnet"),
      acquireLock("athleticnet"),
    ]);
    const fulfilled = results.filter((r) => r.status === "fulfilled");
    const rejected = results.filter((r) => r.status === "rejected");
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect((rejected[0] as PromiseRejectedResult).reason).toBeInstanceOf(
      SyncInProgressError,
    );
  });

  it("releaseLock allows a subsequent acquireLock to succeed", async () => {
    await acquireLock("athleticnet");
    await expect(acquireLock("athleticnet")).rejects.toThrow(SyncInProgressError);

    await releaseLock("athleticnet");
    await expect(acquireLock("athleticnet")).resolves.toBeUndefined();
  });

  it("locking one source doesn't block the other", async () => {
    await acquireLock("athleticnet");
    await expect(acquireLock("athleticnet")).resolves.toBeUndefined();
  });

  it("getSyncHealth reports stale when never synced, not stale after recordSuccess", async () => {
    const before = await getSyncHealth("athleticnet");
    expect(before.stale).toBe(true);
    expect(before.lastSuccessAt).toBeNull();

    await recordSuccess("athleticnet");

    const after = await getSyncHealth("athleticnet");
    expect(after.stale).toBe(false);
    expect(after.lastSuccessAt).not.toBeNull();
  });

  it("takes over a lock that is older than the expiry (an abandoned sync)", async () => {
    await acquireLock("athleticnet");
    // Pretend the sync that took the lock died 20 minutes ago.
    await db
      .update(syncStatus)
      .set({ lockedAt: new Date(Date.now() - 20 * 60 * 1000) })
      .where(eq(syncStatus.source, "athleticnet"));
    await expect(acquireLock("athleticnet")).resolves.toBeUndefined();
  });

  it("does NOT take over a fresh lock", async () => {
    await acquireLock("athleticnet");
    await expect(acquireLock("athleticnet")).rejects.toThrow(SyncInProgressError);
  });
});
