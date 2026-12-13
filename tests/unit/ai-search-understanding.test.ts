import { describe, expect, it } from "vitest";
import { buildIndex, withinOneEdit, type IndexData } from "@/lib/ai-search/name-index";
import { routeQuestion } from "@/lib/ai-search/router";
import { candidateChips, compareChips, defaultChips, finalizeChips } from "@/lib/ai-search/chips";
import { suggestFromIndex, tokensMatch } from "@/lib/ai-search/suggest";
import { eventTokens, findEvent, schoolYearWindow, seasonWord } from "@/lib/ai-search/events";
import { bestPerAthlete, buildEvent, formatMark, noEventResults } from "@/lib/ai-search/event-templates";
import { bestByEvent, buildCompareLog, buildCompareMixed, buildPlayer, type LogEntry } from "@/lib/ai-search/player-templates";
import { buildCompareTeams } from "@/lib/ai-search/templates";
import type { SchedGame } from "@/lib/ai-search/templates";

const ID = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

// Every name below is a made-up fixture. Real names never appear in tests.
const data: IndexData = {
  teams: [
    { id: ID(1), sport: "soccer", gender: "boys", label: "Boys Soccer", seasonLabel: "Fall", caps: { played: 10, upcoming: 0, statGames: 0, rosterCount: 12 } },
    { id: ID(2), sport: "soccer", gender: "girls", label: "Girls Soccer", seasonLabel: "Fall", caps: { played: 12, upcoming: 0, statGames: 0, rosterCount: 12 } },
    { id: ID(3), sport: "baseball", gender: "boys", label: "Boys Baseball", seasonLabel: "Spring", caps: { played: 0, upcoming: 8, statGames: 0, rosterCount: 15 } },
    { id: ID(4), sport: "track", gender: "boys", label: "Boys Indoor Track", seasonLabel: "Winter", caps: { played: 0, upcoming: 0, statGames: 0, rosterCount: 0 } },
    { id: ID(5), sport: "volleyball", gender: "girls", label: "Girls Volleyball", seasonLabel: "Fall", caps: { played: 9, upcoming: 0, statGames: 8, rosterCount: 14 } },
  ].map((t) => ({ ...t, sport: t.sport as never, gender: t.gender as never })),
  athletes: [
    { id: ID(11), first: "Quill", last: "Haverford", name: "Quill Haverford" },
    { id: ID(12), first: "Ignis", last: "Maplewood", name: "Ignis Maplewood" },
    { id: ID(13), first: "Alex", last: "Rowe", name: "Alex Rowe" },
    { id: ID(14), first: "Alex", last: "Stone", name: "Alex Stone" },
  ],
  opponents: [{ name: "Watertown" }],
  events: ["55 Meter Dash", "55 Meter Hurdles", "One Mile Run", "2 Mile Run", "Shot Put", "Long Jump"],
};
const index = buildIndex(data, new Date("2026-11-14T12:00:00Z"));

describe("fuzzy athlete names", () => {
  it("finds an athlete by first name plus last initial", () => {
    expect(index.extract("ignis m").athletes.map((a) => a.id)).toEqual([ID(12)]);
  });
  it("finds an athlete by a unique last name or unique first name", () => {
    expect(index.extract("haverford").athletes.map((a) => a.id)).toEqual([ID(11)]);
    expect(index.extract("how is quill").athletes.map((a) => a.id)).toEqual([ID(11)]);
  });
  it("tolerates one typo in a long name", () => {
    expect(index.extract("haverfard").athletes.map((a) => a.id)).toEqual([ID(11)]);
    expect(withinOneEdit("haverfard", "haverford")).toBe(true);
    expect(withinOneEdit("haverfxrd", "haverford")).toBe(true);
    expect(withinOneEdit("haverf", "haverford")).toBe(false);
  });
  it("uses a first name plus initial to tell apart two athletes with one first name", () => {
    expect(index.extract("alex r").athletes.map((a) => a.id)).toEqual([ID(13)]);
  });
  it("reports a shared first name as ambiguous", () => {
    const m = index.extract("alex");
    expect(m.athletes).toHaveLength(0);
    expect(m.ambiguousAthletes.map((a) => a.id).sort()).toEqual([ID(13), ID(14)]);
  });
  it("does not read common words as names", () => {
    expect(index.extract("will belmont win").athletes).toHaveLength(0);
  });
});

describe("router: players", () => {
  it("shows a player widget for a bare name, a last name, or first name and initial", () => {
    for (const q of ["Quill Haverford", "haverford", "ignis m", "quill stats", "how is quill doing"]) {
      const p = routeQuestion(q, index, []);
      expect(p?.shape, q).toBe("player");
      expect(p?.athletes, q).toHaveLength(1);
    }
  });
  it("offers choices for a shared first name", () => {
    const p = routeQuestion("Alex", index, []);
    expect(p?.shape).toBe("player");
    expect(p?.athletes).toHaveLength(0);
    expect(p?.ambiguousAthletes).toHaveLength(2);
  });
  it("compares two athletes named with 'or', without a judgment word", () => {
    expect(routeQuestion("quill or ignis", index, [])?.shape).toBe("compare");
  });
  it("routes who-is-better between two athletes to judgment with both resolved", () => {
    const p = routeQuestion("who is better ignis m or haverford", index, []);
    expect(p?.shape).toBe("judgment");
    expect(p?.athletes.map((a) => a.id).sort()).toEqual([ID(11), ID(12)]);
  });
  it("resolves 'his stats' from the athlete in the last answer", () => {
    const p = routeQuestion("what about his stats", index, [{ shape: "player", athleteIds: [ID(11)] }]);
    expect(p?.shape).toBe("player");
    expect(p?.athletes[0]?.id).toBe(ID(11));
  });
});

describe("router: teams side by side", () => {
  it("answers 'who is the better team boys or girls soccer' as a team comparison", () => {
    const p = routeQuestion("Who is the better team boys or girls soccer", index, []);
    expect(p?.shape).toBe("compare");
    expect([p?.team?.id, p?.team2?.id]).toEqual([ID(1), ID(2)]);
    expect(p?.athletes).toHaveLength(0);
  });
  it("answers 'boys or girls soccer' and 'boys vs girls soccer' the same way", () => {
    for (const q of ["Boys or girls soccer", "boys vs girls soccer", "compare boys soccer and girls soccer"]) {
      const p = routeQuestion(q, index, []);
      expect(p?.shape, q).toBe("compare");
      expect(p?.team2, q).not.toBeNull();
    }
  });
  it("does not pull athletes from context into a team comparison", () => {
    const p = routeQuestion("boys or girls soccer", index, [{ shape: "compare", athleteIds: [ID(11), ID(12)] }]);
    expect(p?.athletes).toHaveLength(0);
    expect(p?.team2?.id).toBe(ID(2));
  });
  it("resolves 'boys or girls' from the team in the last answer", () => {
    const p = routeQuestion("who has the best record boys or girls", index, [{ shape: "record", teamId: ID(1) }]);
    expect(p?.shape).toBe("compare");
    expect(p?.team2?.id).toBe(ID(2));
  });
  it("answers 'what about girls' with the same kind of question for the other gender", () => {
    const p = routeQuestion("what about girls", index, [{ shape: "results", teamId: ID(1) }]);
    expect(p?.shape).toBe("results");
    expect(p?.team?.id).toBe(ID(2));
  });
  it("still asks which team when only a sport is named", () => {
    const p = routeQuestion("soccer record", index, []);
    expect(p?.ambiguousTeams).toHaveLength(2);
  });
  it("does not treat a multi-sport question as an unclear team", () => {
    const p = routeQuestion("who plays for both soccer and track", index, []);
    expect(p?.shape).toBe("multi");
    expect(p?.ambiguousTeams).toHaveLength(0);
  });
});

describe("router: events", () => {
  it("routes 'who had the fastest 55m dash last year' to the event shape", () => {
    const p = routeQuestion("Who had the fastest 55m dash last year?", index, []);
    expect(p?.shape).toBe("event");
    expect(p?.event).toEqual(["55 Meter Dash"]);
    expect(p?.seasonWord).toBe("last");
    expect(p?.gender).toBeNull();
  });
  it("reads gender and 'this season'", () => {
    const p = routeQuestion("fastest girls 55 meter dash this season", index, []);
    expect(p?.shape).toBe("event");
    expect(p?.gender).toBe("girls");
    expect(p?.seasonWord).toBe("this");
  });
  it("picks the most specific event", () => {
    expect(routeQuestion("fastest 55m hurdles", index, [])?.event).toEqual(["55 Meter Hurdles"]);
    expect(routeQuestion("fastest 55m dash", index, [])?.event).toEqual(["55 Meter Dash"]);
  });
  it("handles field events and the mile", () => {
    expect(routeQuestion("who threw the shot put the farthest", index, [])?.event).toEqual(["Shot Put"]);
    expect(routeQuestion("best long jump last year", index, [])?.event).toEqual(["Long Jump"]);
    expect(routeQuestion("fastest mile", index, [])?.event).toEqual(["One Mile Run"]);
  });
  it("leaves unknown events to the classifier", () => {
    expect(routeQuestion("who had the fastest pole vault last year", index, [])?.shape).not.toBe("event");
  });
});

describe("event matching and school years", () => {
  it("folds '55 meter' and '55m' to one token", () => {
    expect(eventTokens("55 Meter Dash")).toEqual(["55m"]);
    expect(eventTokens("55m dash")).toEqual(["55m"]);
    expect(eventTokens("One Mile Run")).toEqual(["mile"]);
    expect(eventTokens("2 Mile Run")).toEqual(["2", "mile"]);
  });
  it("matches only events whose every word was asked", () => {
    expect(findEvent("fastest 55m dash", data.events!)).toEqual(["55 Meter Dash"]);
    expect(findEvent("fastest 2 mile", data.events!)).toEqual(["2 Mile Run"]);
    expect(findEvent("fastest sprinter", data.events!)).toEqual([]);
  });
  it("reads last and this year", () => {
    expect(seasonWord("fastest last year")).toBe("last");
    expect(seasonWord("previous season")).toBe("last");
    expect(seasonWord("this year")).toBe("this");
    expect(seasonWord("fastest ever")).toBeNull();
  });
  it("turns 'last year' into the previous school year (August to July)", () => {
    expect(schoolYearWindow(new Date(2026, 10, 14), 1)).toEqual({ from: "2025-08-01", to: "2026-08-01", label: "2025-26" });
    expect(schoolYearWindow(new Date(2026, 3, 1), 1)).toEqual({ from: "2024-08-01", to: "2025-08-01", label: "2024-25" });
    expect(schoolYearWindow(new Date(2026, 10, 14), 0).from).toBe("2026-08-01");
  });
});

describe("event answers", () => {
  const rows = [
    { athleteId: "a", value: 7.4, name: "A" },
    { athleteId: "b", value: 7.1, name: "B" },
    { athleteId: "a", value: 7.2, name: "A" },
  ];
  it("keeps one best result per athlete: lowest time, highest distance", () => {
    expect(bestPerAthlete(rows, "time").map((r) => [r.athleteId, r.value])).toEqual([["b", 7.1], ["a", 7.2]]);
    expect(bestPerAthlete(rows, "distance").map((r) => [r.athleteId, r.value])).toEqual([["a", 7.4], ["b", 7.1]]);
  });
  it("formats sprint times, longer times and distances", () => {
    expect(formatMark(7.04, "time")).toBe("7.04");
    expect(formatMark(324.28, "time")).toBe("5:24.28");
    expect(formatMark(14.2, "distance")).toBe("14.20");
  });
  it("names the fastest per team and states only numbers that are in the table", () => {
    const group = (label: string, name: string, v: number) => ({
      label,
      teamId: "t",
      seasonLabel: "Winter 2025-26",
      rows: [{ athleteId: name, name, value: v, place: 3, gameId: "g", date: "2026-01-12" }],
    });
    const { sentence, widget } = buildEvent({
      eventName: "55 Meter Dash",
      type: "time",
      seasonLabel: "Winter 2025-26",
      groups: [group("Boys Indoor Track", "Boy One", 7.04), group("Girls Indoor Track", "Girl One", 9.64)],
      meets: 4,
      athletes: 6,
    });
    const text = sentence.map((s) => s.t).join("");
    expect(text).toContain("Boy One had the fastest 55 Meter Dash for Boys Indoor Track in Winter 2025-26, 7.04.");
    expect(text).toContain("For Girls Indoor Track it was Girl One, 9.64.");
    expect(widget?.groups.map((g) => g.rows[0]?.mark)).toEqual(["7.04", "9.64"]);
    expect(widget?.coverage).toContain("4 meets");
  });
  it("says honestly when the event has no results for the asked season", () => {
    const text = noEventResults({ eventName: "55 Meter Dash", asked: "last year (2025-26)", otherSeasons: ["Winter 2026-27"] }).map((s) => s.t).join("");
    expect(text).toBe("No 55 Meter Dash results are recorded for last year (2025-26). Results for it are recorded for Winter 2026-27.");
    expect(noEventResults({ eventName: "Shot Put", asked: "this year", otherSeasons: [] })[0]?.t).toContain("no recorded results in any season");
  });
});

describe("autocomplete suggestions", () => {
  it("matches every typed word against the start of some word", () => {
    expect(tokensMatch("ignis m", "Ignis Maplewood")).toBe(true);
    expect(tokensMatch("who le", "Who leads girls volleyball in kills?")).toBe(true);
    expect(tokensMatch("zzz", "Ignis Maplewood")).toBe(false);
  });
  it("suggests players, teams and questions, each labelled by kind", () => {
    const kinds = suggestFromIndex("girls", index).map((s) => s.kind);
    expect(kinds).toContain("team");
    expect(kinds).toContain("question");
    expect(suggestFromIndex("ignis m", index)[0]).toMatchObject({ kind: "athlete", id: ID(12) });
  });
  it("only suggests questions the team can really answer", () => {
    const labels = suggestFromIndex("boys baseball", index, { athlete: 0, team: 0, question: 10 }).map((s) => s.label);
    expect(labels).toContain("When is the next boys baseball game?");
    expect(labels).not.toContain("Boys baseball record");
    expect(labels.some((l) => l.startsWith("Who leads"))).toBe(false);
  });
  it("suggests leaders only where stats were recorded", () => {
    const labels = suggestFromIndex("who leads", index, { athlete: 0, team: 0, question: 10 }).map((s) => s.label);
    expect(labels).toEqual(["Who leads girls volleyball in assists?"]);
  });
  it("offers a comparison when two athletes are typed", () => {
    const labels = suggestFromIndex("quill and ignis", index).map((s) => s.label);
    expect(labels).toContain("Compare Quill Haverford and Ignis Maplewood");
  });
  it("suggests nothing under two characters", () => {
    expect(suggestFromIndex("a", index)).toEqual([]);
  });
});

describe("real chips", () => {
  it("builds default suggestions from teams that have results or upcoming games", () => {
    const chips = defaultChips(index);
    expect(chips).toContain("Girls soccer record");
    expect(chips).toContain("When is the next boys baseball game?");
    expect(chips.some((c) => /indoor track/i.test(c))).toBe(false);
    expect(chips.every((c) => routeQuestion(c, index, []) !== null)).toBe(true);
  });
  it("leads with a leaders question only for a team with recorded stats", () => {
    expect(defaultChips(index)).toContain("Who leads girls volleyball in assists?");
  });
  it("does not suggest empty answers after an answer", () => {
    const chips = candidateChips({ shape: "record", team: data.teams[3], judgmentAvailable: true }, index);
    expect(chips.some((c) => /indoor track/i.test(c))).toBe(false);
  });
  it("offers a team comparison for the compare prompt, with no invented names", () => {
    const chips = finalizeChips([...compareChips(index), ...defaultChips(index)], index, null, true);
    expect(chips[0]).toBe("Compare boys soccer and girls soccer");
    expect(chips.join(" ")).not.toMatch(/Tanaka|Moriarty/);
  });
});

describe("comparing athletes in time-and-mark sports", () => {
  const entry = (event: string, value: number, game = "g1"): LogEntry => ({ gameId: game, date: "2026-01-12", opponent: "x", eventName: event, resultType: "time", resultValue: value, place: 5 });
  const side = (name: string, entries: LogEntry[]) => ({ athleteId: name, name, teamLabel: "Boys Indoor Track", entries, gamesPlayed: 10, gamesRecorded: 3 });
  it("keeps the best mark per event", () => {
    expect(bestByEvent([entry("55 Meter Dash", 7.4), entry("55 Meter Dash", 7.1, "g2")]).map((m) => m.value)).toEqual([7.1]);
  });
  it("compares shared events and names who has the better mark", () => {
    const { sentence, widget } = buildCompareLog(side("A", [entry("55 Meter Dash", 7.2), entry("300 Meter Dash", 40)]), side("B", [entry("55 Meter Dash", 7.5), entry("300 Meter Dash", 39)]));
    expect(widget?.rows.slice(0, 2).map((r) => [r.label, r.aBest, r.bBest])).toEqual([["55 Meter Dash", true, false], ["300 Meter Dash", false, true]]);
    expect(sentence.map((s) => s.t).join("")).toContain("even across their 2 shared events");
  });
  it("names the leader when one has more better marks", () => {
    const { sentence } = buildCompareLog(side("A", [entry("55 Meter Dash", 7.2), entry("300 Meter Dash", 38)]), side("B", [entry("55 Meter Dash", 7.5), entry("300 Meter Dash", 39)]));
    expect(sentence.map((s) => s.t).join("")).toBe("A has the better mark in 2 of 2 shared events against B.");
  });
  it("says there is no head-to-head when no event is shared, and still shows both", () => {
    const { sentence, widget } = buildCompareLog(side("A", [entry("55 Meter Dash", 7.2)]), side("B", [entry("One Mile Run", 330)]));
    expect(sentence[0]?.t).toContain("have not competed in the same events");
    expect(widget?.rows.map((r) => r.label)).toEqual(["Events", "Meets"]);
  });
  it("declines honestly when one side has no results", () => {
    const { sentence, widget } = buildCompareLog(side("A", []), side("B", [entry("55 Meter Dash", 7.5)]));
    expect(widget).toBeNull();
    expect(sentence[0]?.t).toContain("no recorded results yet");
  });
  it("shows a counting-sport athlete next to a runner without ranking them", () => {
    const { sentence, widget } = buildCompareMixed(
      { athleteId: "a", name: "A", teamLabel: "Boys Soccer", gamesPlayed: 10, gamesRecorded: 8, seasonLine: "5 G, 2 A" },
      { athleteId: "b", name: "B", teamLabel: "Boys Indoor Track", gamesPlayed: 10, gamesRecorded: 3, seasonLine: "2 events" },
    );
    expect(sentence[0]?.t).toContain("no fair way to rank them");
    expect(widget?.rows.every((r) => !r.aBest && !r.bBest)).toBe(true);
  });
});

describe("player widget", () => {
  it("shows best marks and counts for a runner, with only numbers that are in the tiles", () => {
    const { sentence, widget } = buildPlayer({
      name: "Pat Example",
      href: "/athlete/x",
      classLabel: "Grade 10",
      teams: [
        {
          label: "Boys Indoor Track",
          href: "/team/t",
          jersey: null,
          seasonLabel: "Winter 2025-26",
          shape: "trackAndField",
          gamesPlayed: 12,
          gamesRecorded: 2,
          summary: { kind: "log", entries: [{ gameId: "g", date: "2026-01-19", opponent: "x", eventName: "One Mile Run", resultType: "time", resultValue: 324.28, place: 35 }] },
          recent: [],
        },
      ],
    });
    expect(sentence.map((s) => s.t).join("")).toBe("Pat Example (Grade 10) is on Boys Indoor Track. Results are recorded in 1 event over 2 meets.");
    expect(widget?.teams[0]?.lines[0]).toMatchObject({ label: "One Mile Run", value: "5:24.28, 35th" });
    expect(widget?.teams[0]?.tiles.map((t) => t.value)).toEqual(["1", "2", "35th"]);
  });
  it("shows season totals for a counting sport", () => {
    const { sentence } = buildPlayer({
      name: "Pat Example",
      href: "/athlete/x",
      classLabel: null,
      teams: [{ label: "Boys Soccer", href: "/team/t", jersey: 9, seasonLabel: "Fall 2026", shape: "invasion", gamesPlayed: 10, gamesRecorded: 8, summary: { kind: "totals", totals: { goals: 5, assists: 2, shots: 11, saves: 0 } }, recent: [] }],
    });
    expect(sentence.map((s) => s.t).join("")).toBe("Pat Example is on Boys Soccer. This season: 5 G, 2 A, 11 SH in 8 games with stats.");
  });
});

describe("team comparison template", () => {
  const g = (id: string, a: number | null, b: number | null): SchedGame => ({ gameId: id, opponent: "x", date: "2026-10-01", homeAway: "home", status: "stats_synced", teamScore: a, opponentScore: b });
  it("adds a win-percentage verdict and a Win pct row", () => {
    const { sentence, widget } = buildCompareTeams(
      { label: "Boys Soccer", games: [g("1", 1, 0), g("2", 0, 1), g("3", 0, 1)] },
      { label: "Girls Soccer", games: [g("4", 2, 0), g("5", 1, 0), g("6", 0, 1)] },
      { verdict: true },
    );
    const text = sentence.map((s) => s.t).join("");
    expect(text).toContain("On win percentage, Girls Soccer has the better season, .667 to .333 for Boys Soccer.");
    expect(widget?.rows.find((r) => r.label === "Win pct")).toMatchObject({ a: ".333", b: ".667", bBest: true });
  });
});

describe("unknown player names", () => {
  it("recognises a bare capitalised name and says nobody was found", async () => {
    const { looksLikePersonName, playerNotFoundAnswer } = await import("@/lib/ai-search/answers");
    expect(looksLikePersonName("Arda Akay", index)).toBe(true);
    expect(looksLikePersonName("Boys soccer record", index)).toBe(false);
    expect(looksLikePersonName("Who leads boys soccer in goals?", index)).toBe(false);
    const a = playerNotFoundAnswer("Arda Akay");
    expect(a.kind).toBe("decline");
    expect(a.sentence.map((s) => s.t).join("")).toBe("I couldn't find a player named Arda Akay on any Belmont roster.");
    expect(a.chips).toEqual([]);
  });
});
