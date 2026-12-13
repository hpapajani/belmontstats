import { describe, expect, it } from "vitest";
import { formatDisplayDate } from "@/lib/game/format-date";
import {
  buildCompareAthletes,
  buildLast,
  buildLeaders,
  buildNext,
  buildRecord,
  buildResults,
  buildRoster,
  type CompareSide,
  type SchedGame,
  type TeamStatRow,
} from "@/lib/ai-search/templates";
import { athleteCoverageOk, findStatInText, formatStat, getStatDef, leaderColumns, statValue, teamCoverageOk } from "@/lib/stats/definitions";
import {
  collectNumbers,
  numbersAppearIn,
  prepareTable,
  validateJudgment,
} from "@/lib/ai-search/judgment";
import { parseClassifierJson } from "@/lib/ai-search/classifier";
import { CLOSED_BREAKER, applyFailure, applySuccess, isBreakerOpen, nextPacificMidnight, pacificDay } from "@/lib/ai-search/limits";
import type { Seg } from "@/lib/ai-search/types";

const text = (segs: Seg[]) => segs.map((s) => s.t).join("");

const g = (id: string, date: string, opp: string, us: number | null, them: number | null, ha: "home" | "away" = "home"): SchedGame => ({
  gameId: id,
  opponent: opp,
  date,
  homeAway: ha,
  status: us === null ? "scheduled" : "final_score_only",
  teamScore: us,
  opponentScore: them,
});

const games: SchedGame[] = [
  g("g1", "2026-10-03", "Wellesley", 2, 2, "away"),
  g("g2", "2026-10-07", "Brookline", 1, 2),
  g("g3", "2026-10-24", "Waltham", 4, 2, "away"),
  g("g4", "2026-11-07", "Watertown", 3, 1),
  g("g5", "2026-12-04", "Lexington", null, null),
  g("g6", "2026-12-08", "Arlington", null, null, "away"),
];

describe("stat definitions", () => {
  it("finds a stat by alias, longest alias first", () => {
    expect(findStatInText("who has the most goals")?.key).toBe("goals");
    expect(findStatInText("who has the most penalty goals", "rugby")?.key).toBe("penaltyGoals");
    expect(findStatInText("who is the best")).toBeNull();
  });

  it("computes ratio stats and refuses to divide by zero", () => {
    const pct = getStatDef("shotPct")!;
    expect(statValue(pct, { goals: 14, shots: 41 })).toBeCloseTo(0.341, 3);
    expect(statValue(pct, { goals: 0, shots: 0 })).toBeNull();
    expect(formatStat(pct, 14 / 41)).toBe(".341");
  });

  it("limits leader columns to three counting stats per shape", () => {
    expect(leaderColumns("invasion").map((d) => d.key)).toEqual(["goals", "assists", "shots"]);
  });

  it("applies the 70% team rule and the 70% plus 5 game athlete rule", () => {
    expect(teamCoverageOk(14, 16)).toBe(true);
    expect(teamCoverageOk(3, 16)).toBe(false);
    expect(teamCoverageOk(0, 0)).toBe(false);
    expect(athleteCoverageOk(5, 7)).toBe(true);
    expect(athleteCoverageOk(4, 4)).toBe(false); // fewer than 5 games
    expect(athleteCoverageOk(5, 10)).toBe(false); // under 70%
  });
});

describe("record, last, next, results, roster templates", () => {
  it("states the record and the last game, with numbers that are in the widget", () => {
    const { sentence, widget } = buildRecord({ label: "Boys Soccer", teamHref: "/team/x", games });
    expect(text(sentence)).toBe(`Boys Soccer is 2-1-1 this season. In their last game they beat Watertown 3-1 on ${formatDisplayDate("2026-11-07")}.`);
    expect(widget?.tiles[0]).toEqual({ value: "2-1-1", label: "Record" });
    expect(widget?.last5[0]).toMatchObject({ result: "W", score: "3-1", opponent: "Watertown" });
    expect(widget?.last5).toHaveLength(4);
    expect(widget?.tiles.find((t) => t.label === "Difference")?.value).toBe("+3");
  });

  it("says so when no results are recorded", () => {
    const r = buildRecord({ label: "Girls Soccer", teamHref: "/team/y", games: [games[4]!] });
    expect(text(r.sentence)).toBe("Girls Soccer has no recorded results yet this season.");
    expect(r.widget).toBeNull();
  });

  it("answers 'did we beat X' with yes or no", () => {
    const yes = buildLast({ label: "Boys Soccer", opponent: "Watertown", games, askedWin: true, todayIso: "2026-11-14" });
    expect(text(yes.sentence)).toBe(`Yes. Boys Soccer beat Watertown 3-1 at home on ${formatDisplayDate("2026-11-07")}.`);
    const no = buildLast({ label: "Boys Soccer", opponent: "Brookline", games, askedWin: true, todayIso: "2026-11-14" });
    expect(text(no.sentence).startsWith("No. Boys Soccer lost to Brookline 1-2")).toBe(true);
    expect(no.widget?.score).toBe("1-2");
  });

  it("notes when only the final score was recorded", () => {
    const r = buildLast({ label: "Boys Soccer", opponent: "Waltham", games, askedWin: false, todayIso: "2026-11-14" });
    expect(r.widget?.note).toBe("Only the final score was recorded for this game.");
    expect(r.widget?.home.name).toBe("Waltham"); // away game: opponent listed first
  });

  it("handles a game that has not been played and one that is not on the schedule", () => {
    const future = buildLast({ label: "Boys Soccer", opponent: "Lexington", games, askedWin: true, todayIso: "2026-11-14" });
    expect(text(future.sentence)).toContain("hasn't played Lexington yet");
    const none = buildLast({ label: "Boys Soccer", opponent: "Newton", games, askedWin: false, todayIso: "2026-11-14" });
    expect(text(none.sentence)).toContain("no game against Newton");
  });

  it("marks only the asked-about game in the next-games table", () => {
    const { sentence, widget } = buildNext({ label: "Boys Soccer", teamHref: "/team/x", games, todayIso: "2026-11-14" });
    expect(text(sentence)).toBe(`Boys Soccer plays Lexington at home on Friday, ${formatDisplayDate("2026-12-04")}.`);
    expect(widget?.rows.map((r) => r.ask)).toEqual([true, false]);
    expect(widget?.rows[0]?.date).toBe(formatDisplayDate("2026-12-04"));
  });

  it("reports no upcoming games", () => {
    const r = buildNext({ label: "Boys Soccer", teamHref: "/t", games, todayIso: "2027-01-01" });
    expect(text(r.sentence)).toContain("no upcoming games");
    expect(r.widget).toBeNull();
  });

  it("summarizes results and notes truncation", () => {
    const many = Array.from({ length: 7 }, (_, i) => g(`m${i}`, `2026-10-0${i + 1}`, `Opp ${i}`, 1, 0));
    const r = buildResults({ label: "Boys Soccer", teamHref: "/t", games: many });
    expect(text(r.sentence)).toBe("Boys Soccer has won 7, lost 0 of its 7 games this season.");
    expect(r.widget?.rows).toHaveLength(5);
    expect(r.widget?.note).toBe("Showing the latest 5 of 7 games.");
  });

  it("orders the roster by jersey number", () => {
    const r = buildRoster({
      label: "Boys Soccer",
      seasonLabel: "2026 fall",
      roster: [
        { id: "a", firstName: "Zed", lastName: "Z", jerseyNumber: 9 },
        { id: "b", firstName: "Amy", lastName: "A", jerseyNumber: 2 },
        { id: "c", firstName: "Nobody", lastName: "N", jerseyNumber: null },
      ],
    });
    expect(r.widget?.players.map((p) => p.id)).toEqual(["b", "a", "c"]);
    expect(text(r.sentence)).toBe("Boys Soccer has 3 players on its 2026 fall roster.");
  });
});

describe("leaders template and the sparse-data rules", () => {
  const rows: TeamStatRow[] = [
    { athleteId: "r", name: "Ryo Tanaka", gp: 16, totals: { goals: 14, assists: 6, shots: 41 } },
    { athleteId: "j", name: "Jack Moriarty", gp: 16, totals: { goals: 9, assists: 7, shots: 33 } },
    { athleteId: "e", name: "Eli Brandt", gp: 15, totals: { goals: 6, assists: 4, shots: 29 } },
  ];
  const base = {
    label: "Boys Soccer",
    teamHref: "/team/x",
    columns: leaderColumns("invasion"),
    stat: getStatDef("goals")!,
    rows,
    teamGamesPlayed: 16,
    teamGamesRecorded: 14,
    teamCoverageOk: true,
  };

  it("names the leader and the runner up with a coverage line", () => {
    const r = buildLeaders(base);
    expect(text(r.sentence)).toBe("Ryo Tanaka leads Boys Soccer with 14 goals this season. Jack Moriarty is next with 9.");
    expect(r.widget?.coverage).toBe("Stats recorded for 14 of 16 games.");
    expect(r.widget?.rows[0]?.name).toBe("Ryo Tanaka");
  });

  it("reports a tie instead of picking one", () => {
    const tied = buildLeaders({ ...base, rows: rows.map((x) => (x.athleteId === "r" ? { ...x, totals: { ...x.totals, goals: 9 } } : x)) });
    expect(text(tied.sentence)).toContain("tied for the Boys Soccer lead with 9 goals");
  });

  it("declines to rank when under 70% of games have stats", () => {
    const r = buildLeaders({ ...base, teamGamesRecorded: 3, teamCoverageOk: false });
    expect(text(r.sentence)).toBe("Stats were recorded for only 3 of 16 Boys Soccer games, so there isn't enough to show goals leaders yet.");
    expect(r.widget).toBeNull();
  });

  it("answers a one-athlete stat question with a rank", () => {
    const r = buildLeaders({ ...base, focusAthleteId: "j" });
    expect(text(r.sentence)).toBe("Jack Moriarty has 9 goals this season, 2nd on Boys Soccer.");
  });

  it("says no games are played yet", () => {
    expect(text(buildLeaders({ ...base, teamGamesPlayed: 0, teamGamesRecorded: 0, teamCoverageOk: false }).sentence)).toContain("hasn't played any games");
  });
});

describe("compare template", () => {
  const side = (over: Partial<CompareSide>): CompareSide => ({
    athleteId: "a",
    name: "Ryo Tanaka",
    teamLabel: "Boys Soccer",
    gamesPlayed: 16,
    gamesRecorded: 16,
    totals: { goals: 14, assists: 6, shots: 41, saves: 0 },
    coverageOk: true,
    ...over,
  });
  const columns = leaderColumns("invasion");

  it("states who leads each stat and marks the better value", () => {
    const a = side({});
    const c = side({ athleteId: "b", name: "Jack Moriarty", totals: { goals: 9, assists: 7, shots: 33, saves: 0 } });
    const r = buildCompareAthletes(a, c, columns, true);
    expect(text(r.sentence)).toBe("Ryo Tanaka has more goals this season, 14 to 9. Jack Moriarty has more assists, 7 to 6.");
    const goals = r.widget?.rows.find((x) => x.label === "Goals");
    expect(goals).toMatchObject({ a: "14", b: "9", aBest: true, bBest: false });
    expect(r.widget?.rows.some((x) => x.label === "Goals per game")).toBe(true);
  });

  it("declines the whole comparison when one athlete is short on stats", () => {
    const a = side({});
    const c = side({ athleteId: "b", name: "Jack Moriarty", gamesRecorded: 0, coverageOk: false, totals: { goals: 0, assists: 0, shots: 0, saves: 0 } });
    const r = buildCompareAthletes(a, c, columns, true);
    expect(text(r.sentence)).toContain("I can't make a fair comparison yet");
    expect(r.widget?.rows.every((x) => x.b === null)).toBe(true);
    expect(r.widget?.coverage).toContain("Jack Moriarty has stats for 0 of 16 games");
  });

  it("says different sports can't be lined up", () => {
    const r = buildCompareAthletes(side({}), side({ athleteId: "b", name: "Sam", teamLabel: "Boys Indoor Track", totals: null }), columns, false);
    expect(text(r.sentence)).toContain("play different sports");
  });
});

describe("judgment number check", () => {
  const a = { athleteId: "a", name: "Ryo", teamId: "t", teamLabel: "Boys Soccer", sport: "soccer", shape: "invasion", gamesPlayed: 16, gamesRecorded: 16, totals: { goals: 14 }, coverageOk: true, perGame: { goals: 0.875 }, teamAvgPerGame: { goals: 0.4 }, rankOnTeam: { goals: 1 }, teamSize: 12 } as never;
  const c = { athleteId: "b", name: "Jack", teamId: "t", teamLabel: "Boys Soccer", sport: "soccer", shape: "invasion", gamesPlayed: 16, gamesRecorded: 16, totals: { goals: 9 }, coverageOk: true, perGame: { goals: 0.5625 }, teamAvgPerGame: { goals: 0.4 }, rankOnTeam: { goals: 3 }, teamSize: 12 } as never;
  const table = prepareTable("who is better", a, c);
  const allowed = collectNumbers(table);

  it("collects every number in the prepared table, rounded to two places", () => {
    expect(allowed.has(0.88)).toBe(true);
    expect(allowed.has(14)).toBe(true);
    expect(allowed.has(12)).toBe(true);
  });

  it("accepts numbers copied from the table and rejects invented ones", () => {
    expect(numbersAppearIn("Ryo scores 0.88 goals per game and ranks 1 of 12.", allowed)).toBe(true);
    expect(numbersAppearIn("Ryo scored 15 goals.", allowed)).toBe(false);
    expect(numbersAppearIn("Ryo has no numbers here.", allowed)).toBe(true);
  });

  it("accepts a percent form of a table ratio", () => {
    expect(numbersAppearIn("Ryo scores on 88% of games.", allowed)).toBe(true);
  });

  it("validates the model's JSON, including the number check", () => {
    const ok = JSON.stringify({ verdict: "Ryo is the stronger scorer.", evidence: ["Ryo scores 0.88 goals per game.", "Jack ranks 3 of 12."], caveat: "" });
    // T1.21: the safety net adds "In stats tracked: " when the model leaves it out.
    expect(validateJudgment(ok, table)?.verdict).toBe("In stats tracked: Ryo is the stronger scorer.");
    const bad = JSON.stringify({ verdict: "Ryo is better.", evidence: ["He has 21 goals."], caveat: "" });
    expect(validateJudgment(bad, table)).toBeNull();
    expect(validateJudgment("not json", table)).toBeNull();
    expect(validateJudgment(JSON.stringify({ verdict: "", evidence: [], caveat: "" }), table)).toBeNull();
    expect(validateJudgment("```json\n" + ok + "\n```", table)).not.toBeNull();
  });
});

describe("classifier output parsing", () => {
  it("parses constrained JSON", () => {
    expect(parseClassifierJson('{"shape":"leaders","team":"boys soccer","stat":"goals","athletes":[],"opponent":""}')).toEqual({
      shape: "leaders",
      team: "boys soccer",
      stat: "goals",
      athletes: [],
      opponent: undefined,
    });
  });

  it("treats none, bad JSON and a missing shape as no result", () => {
    expect(parseClassifierJson('{"shape":"none"}')).toBeNull();
    expect(parseClassifierJson("nope")).toBeNull();
    expect(parseClassifierJson("{}")).toBeNull();
  });
});

describe("circuit breaker transitions", () => {
  const now = Date.UTC(2026, 10, 14, 20, 0, 0);

  it("a 429 blocks Gemini until midnight Pacific", () => {
    const s = applyFailure(CLOSED_BREAKER, "rate_limited", now);
    expect(isBreakerOpen(s, now + 3_600_000)).toBe(true);
    expect(s.openUntil).toBe(nextPacificMidnight(now));
    expect(pacificDay(s.openUntil + 1000)).not.toBe(pacificDay(now));
    expect(isBreakerOpen(s, s.openUntil)).toBe(false);
  });

  it("three failures in a row within 10 minutes open it for 10 minutes", () => {
    let s = applyFailure(CLOSED_BREAKER, "other", now);
    s = applyFailure(s, "other", now + 60_000);
    expect(isBreakerOpen(s, now + 61_000)).toBe(false);
    s = applyFailure(s, "other", now + 120_000);
    expect(isBreakerOpen(s, now + 121_000)).toBe(true);
    expect(isBreakerOpen(s, now + 120_000 + 10 * 60_000)).toBe(false);
  });

  it("failures more than 10 minutes apart do not add up", () => {
    let s = applyFailure(CLOSED_BREAKER, "other", now);
    s = applyFailure(s, "other", now + 11 * 60_000);
    s = applyFailure(s, "other", now + 22 * 60_000);
    expect(isBreakerOpen(s, now + 22 * 60_000 + 1)).toBe(false);
  });

  it("a failed probe reopens it at once, and a success closes it", () => {
    let s = applyFailure(applyFailure(applyFailure(CLOSED_BREAKER, "other", now), "other", now + 1000), "other", now + 2000);
    const later = s.openUntil + 1000;
    expect(isBreakerOpen(s, later)).toBe(false);
    s = applyFailure(s, "other", later);
    expect(isBreakerOpen(s, later + 1)).toBe(true);
    expect(applySuccess()).toEqual(CLOSED_BREAKER);
  });
});
