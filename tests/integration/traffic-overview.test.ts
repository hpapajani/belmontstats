import { beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db/client";
import { pageView } from "@/schema";
import { getFanOverview } from "@/lib/db/traffic";
import { resetDb } from "../helpers/db";

describe("getFanOverview", () => {
  beforeEach(async () => {
    await resetDb();
    await db.delete(pageView); // resetDb does not clear page views
  });

  it("counts fan visits only, compares with the previous 30 days, and zero-fills the trend", async () => {
    const now = new Date("2026-12-13T17:00:00Z");
    const daysAgo = (n: number) => new Date(now.getTime() - n * 24 * 60 * 60 * 1000);
    await db.insert(pageView).values([
      { path: "/", viewType: "fan", userAgentHash: "a", timestamp: daysAgo(1) },
      { path: "/", viewType: "fan", userAgentHash: "a", timestamp: daysAgo(2) },
      { path: "/", viewType: "fan", userAgentHash: "b", timestamp: daysAgo(3) },
      { path: "/entry/x", viewType: "crew", userAgentHash: "c", timestamp: daysAgo(1) },
      { path: "/", viewType: "fan", userAgentHash: "d", timestamp: daysAgo(40) },
    ]);
    const o = await getFanOverview(now);
    expect(o.fanViews30d).toBe(3);
    expect(o.fanViewsPrev30d).toBe(1);
    expect(o.uniqueViewers30d).toBe(2);
    expect(o.trend).toHaveLength(30);
    expect(o.trend.reduce((n, t) => n + t.views, 0)).toBe(3);
  });
});
