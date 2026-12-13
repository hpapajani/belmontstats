import { beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db/client";
import { game } from "@/schema";
import { eq } from "drizzle-orm";
import { getGamesArchive, getGamesOverview } from "@/lib/db/admin-games";
import { resetDb } from "../helpers/db";
import { seedGame } from "../helpers/seed";

// 8:00 PM Eastern on Sat Dec 13, 2026 (already Dec 14 in UTC).
const EVENING = new Date("2026-12-14T01:00:00Z");

describe("getGamesOverview (time-first Games page)", () => {
  beforeEach(async () => {
    await resetDb();
  });

  it("at 8 PM Eastern, today's game is in Today (not in Needs attention) even though UTC says tomorrow", async () => {
    await seedGame({ sport: "soccer", gender: "boys", date: "2026-12-13", opponent: "Tonight" });
    const o = await getGamesOverview(EVENING);
    expect(o.today).toBe("2026-12-13");
    expect(o.todayGames.map((g) => g.opponent)).toEqual(["Tonight"]);
    expect(o.needsAttention).toHaveLength(0);
  });

  it("tomorrow's game stays in Upcoming the evening before", async () => {
    await seedGame({ sport: "soccer", gender: "boys", date: "2026-12-14", opponent: "Tomorrow" });
    const o = await getGamesOverview(EVENING);
    expect(o.upcoming.map((g) => g.opponent)).toEqual(["Tomorrow"]);
    expect(o.todayGames).toHaveLength(0);
    expect(o.nextGame?.opponent).toBe("Tomorrow");
  });

  it("just after midnight Eastern the same game moves from Upcoming to Today", async () => {
    await seedGame({ sport: "soccer", gender: "boys", date: "2026-12-14", opponent: "Tomorrow" });
    const o = await getGamesOverview(new Date("2026-12-14T05:00:00Z"));
    expect(o.todayGames.map((g) => g.opponent)).toEqual(["Tomorrow"]);
  });

  it("Needs attention lists played games with no stats from the last 14 days only, newest first", async () => {
    await seedGame({ sport: "soccer", gender: "boys", date: "2026-12-12", opponent: "Yesterday" });
    await seedGame({ sport: "soccer", gender: "boys", date: "2026-12-01", opponent: "TwelveDaysAgo" });
    await seedGame({ sport: "soccer", gender: "boys", date: "2026-11-20", opponent: "TooOld" });
    await seedGame({ sport: "soccer", gender: "boys", date: "2026-12-10", opponent: "HasStats", gameStatus: "stats_submitted" });
    const o = await getGamesOverview(EVENING);
    expect(o.needsAttention.map((g) => g.opponent)).toEqual(["Yesterday", "TwelveDaysAgo"]);
  });

  it("Upcoming covers only the next 14 days; a later game is the 'next game' when today is empty", async () => {
    await seedGame({ sport: "soccer", gender: "boys", date: "2026-12-20", opponent: "Soon" });
    await seedGame({ sport: "soccer", gender: "boys", date: "2027-02-01", opponent: "Far" });
    const o = await getGamesOverview(EVENING);
    expect(o.upcoming.map((g) => g.opponent)).toEqual(["Soon"]);
    expect(o.nextGame?.opponent).toBe("Soon");
  });

  it("deleted games never show; a game with no code issued says so (and track games never use codes)", async () => {
    const { gameId } = await seedGame({ sport: "soccer", gender: "boys", date: "2026-12-13", opponent: "Gone" });
    await db.update(game).set({ deletedAt: new Date() }).where(eq(game.id, gameId));
    await seedGame({ sport: "soccer", gender: "girls", date: "2026-12-13", opponent: "Kept" });
    await seedGame({ sport: "track", gender: "girls", date: "2026-12-13", opponent: "Meet" });
    const o = await getGamesOverview(EVENING);
    const byOpp = Object.fromEntries(o.todayGames.map((g) => [g.opponent, g]));
    expect(byOpp["Gone"]).toBeUndefined();
    expect(byOpp["Kept"]?.codeState).toBe("none");
    expect(byOpp["Meet"]?.codeState).toBe("not_applicable");
  });
});

describe("getGamesArchive", () => {
  beforeEach(async () => {
    await resetDb();
  });

  it("pages 50 per page, newest first, and reports the total", async () => {
    const first = await seedGame({ sport: "soccer", gender: "boys", date: "2026-01-01", opponent: "G000" });
    for (let i = 1; i < 55; i++) {
      const day = String((i % 28) + 1).padStart(2, "0");
      const month = String(Math.floor(i / 28) + 1).padStart(2, "0");
      await seedGame({ sport: "soccer", gender: "boys", teamId: first.teamId, date: `2026-${month}-${day}`, opponent: `G${String(i).padStart(3, "0")}` });
    }
    const p1 = await getGamesArchive({ page: 1 }, EVENING);
    const p2 = await getGamesArchive({ page: 2 }, EVENING);
    expect(p1.total).toBe(55);
    expect(p1.rows).toHaveLength(50);
    expect(p2.rows).toHaveLength(5);
    const dates = p1.rows.map((r) => r.date);
    expect([...dates].sort().reverse()).toEqual(dates);
  }, 120_000);

  it("search finds by opponent, by team name; status filter uses effective status", async () => {
    await seedGame({ sport: "soccer", gender: "boys", date: "2026-12-01", opponent: "Weston" });
    await seedGame({ sport: "ice_hockey", gender: "girls", date: "2026-12-02", opponent: "Arlington", gameStatus: "stats_submitted" });
    expect((await getGamesArchive({ search: "west" }, EVENING)).rows.map((r) => r.opponent)).toEqual(["Weston"]);
    expect((await getGamesArchive({ search: "girls ice" }, EVENING)).rows.map((r) => r.opponent)).toEqual(["Arlington"]);
    expect((await getGamesArchive({ status: "awaiting_stats" }, EVENING)).rows.map((r) => r.opponent)).toEqual(["Weston"]);
    expect((await getGamesArchive({ status: "stats_submitted" }, EVENING)).rows.map((r) => r.opponent)).toEqual(["Arlington"]);
    expect((await getGamesArchive({ status: "scheduled" }, EVENING)).rows).toHaveLength(0);
  });

  it("treats % and _ in the search box as plain characters", async () => {
    await seedGame({ sport: "soccer", gender: "boys", date: "2026-12-01", opponent: "Weston" });
    expect((await getGamesArchive({ search: "%" }, EVENING)).rows).toHaveLength(0);
  });
});
