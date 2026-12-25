import { beforeEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { contributionRecord, mergeLog, rateLimitBucket } from "@/schema";
import { runRetentionCleanup } from "@/lib/db/retention";
import { resetDb } from "../helpers/db";

const DAY = 24 * 60 * 60 * 1000;

/** Each table gets one OLD row (should be cleaned) and one NEW row (should be untouched). */
describe("runRetentionCleanup", () => {
  const now = new Date("2026-12-21T12:00:00Z");
  const ago = (days: number) => new Date(now.getTime() - days * DAY);

  beforeEach(async () => {
    await resetDb();
  });

  it("deletes rate-limit rows older than 2 days and keeps recent ones", async () => {
    await db.insert(rateLimitBucket).values([
      { key: "search:203.0.113.5", windowStart: ago(3), count: 4 },
      { key: "search:203.0.113.6", windowStart: ago(1), count: 2 },
    ]);
    const result = await runRetentionCleanup(now);
    expect(result.rateLimitRowsDeleted).toBe(1);
    const left = await db.select().from(rateLimitBucket);
    expect(left.map((r) => r.key)).toEqual(["search:203.0.113.6"]);
  });

  it("overwrites crew IPs older than 1 year with 'removed' and keeps newer ones", async () => {
    await db.insert(contributionRecord).values([
      { contributorName: "Old", action: "submit", resource: "r1", ipAddress: "198.51.100.1", createdAt: ago(400) },
      { contributorName: "New", action: "submit", resource: "r2", ipAddress: "198.51.100.2", createdAt: ago(30) },
    ]);
    const result = await runRetentionCleanup(now);
    expect(result.contributionIpsRemoved).toBe(1);
    const [old] = await db.select().from(contributionRecord).where(eq(contributionRecord.contributorName, "Old"));
    const [recent] = await db.select().from(contributionRecord).where(eq(contributionRecord.contributorName, "New"));
    expect(old?.ipAddress).toBe("removed");
    expect(old?.resource).toBe("r1"); // the rest of the audit row survives
    expect(recent?.ipAddress).toBe("198.51.100.2");

    // Running again changes nothing more.
    expect((await runRetentionCleanup(now)).contributionIpsRemoved).toBe(0);
  });

  it("overwrites merge-log IPs older than 1 year with 'removed' and keeps newer ones", async () => {
    const base = {
      survivorId: crypto.randomUUID(),
      loserId: crypto.randomUUID(),
      survivorName: "A",
      snapshot: {},
    };
    await db.insert(mergeLog).values([
      { ...base, loserName: "Old", ipAddress: "198.51.100.3", createdAt: ago(400) },
      { ...base, loserName: "New", ipAddress: "198.51.100.4", createdAt: ago(30) },
    ]);
    const result = await runRetentionCleanup(now);
    expect(result.mergeLogIpsRemoved).toBe(1);
    const [old] = await db.select().from(mergeLog).where(eq(mergeLog.loserName, "Old"));
    const [recent] = await db.select().from(mergeLog).where(eq(mergeLog.loserName, "New"));
    expect(old?.ipAddress).toBe("removed");
    expect(recent?.ipAddress).toBe("198.51.100.4");
  });
});
