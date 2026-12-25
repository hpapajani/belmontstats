import { describe, expect, it } from "vitest";
import { buildIndex, allSportsIn } from "@/lib/ai-search/name-index";
import { parsedFromClassifier, routeQuestion } from "@/lib/ai-search/router";
import { candidateChips, finalizeChips, filterChips } from "@/lib/ai-search/chips";
import { maskQuestion } from "@/lib/ai-search/fallthrough";
import { shapeContext } from "@/lib/ai-search/follow-up";

const ID = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

const index = buildIndex(
  {
    teams: [
      { id: ID(1), sport: "soccer", gender: "boys", label: "Boys Soccer", seasonLabel: "2026 fall" },
      { id: ID(2), sport: "soccer", gender: "girls", label: "Girls Soccer", seasonLabel: "2026 fall" },
      { id: ID(3), sport: "basketball", gender: "girls", label: "Girls Basketball", seasonLabel: "2026 winter" },
      { id: ID(4), sport: "track", gender: "boys", label: "Boys Indoor Track", seasonLabel: "2026 winter" },
      { id: ID(5), sport: "field_hockey", gender: "girls", label: "Girls Field Hockey", seasonLabel: "2026 fall" },
    ],
    athletes: [
      { id: ID(11), first: "Ryo", last: "Tanaka", name: "Ryo Tanaka" },
      { id: ID(12), first: "Jack", last: "Moriarty", name: "Jack Moriarty" },
      { id: ID(13), first: "Sam", last: "Okafor", name: "Sam Okafor" },
    ],
    opponents: [{ name: "Watertown" }, { name: "Concord-Carlisle" }, { name: "Lexington" }],
  },
  new Date("2026-11-14T12:00:00Z"),
);

describe("name index", () => {
  it("resolves sport and gender into one team", () => {
    const m = index.extract("Who leads boys soccer in goals?");
    expect(m.teams.map((t) => t.id)).toEqual([ID(1)]);
  });

  it("reports ambiguity when gender is missing", () => {
    expect(index.extract("soccer record").teams).toHaveLength(2);
  });

  it("does not read hockey as field hockey or the other way round", () => {
    expect(index.extract("girls field hockey record").teams.map((t) => t.id)).toEqual([ID(5)]);
  });

  it("finds athletes by full name and by unique last name", () => {
    expect(index.extract("Compare Ryo Tanaka and Jack Moriarty").athletes.map((a) => a.id)).toEqual([ID(11), ID(12)]);
    expect(index.extract("how is tanaka doing").athletes.map((a) => a.id)).toEqual([ID(11)]);
  });

  it("finds opponents, including hyphenated names", () => {
    expect(index.extract("did we beat concord carlisle").opponents[0]?.name).toBe("Concord-Carlisle");
  });

  it("lists every sport in a question", () => {
    expect(allSportsIn("Who plays for both soccer and track?")).toEqual(expect.arrayContaining(["soccer", "track"]));
  });

  it("suggests athletes and teams for the header lookup", () => {
    const s = index.suggest("ryo");
    expect(s[0]).toMatchObject({ kind: "athlete", id: ID(11) });
  });
});

describe("router: known shapes", () => {
  const shapeOf = (q: string, ctx = []) => routeQuestion(q, index, ctx)?.shape ?? null;

  it("matches the shapes in AI-SEARCH-PLAN.md section 3", () => {
    expect(shapeOf("Boys soccer record")).toBe("record");
    expect(shapeOf("Did we beat Watertown?")).toBe("last");
    expect(shapeOf("When is the next girls basketball game?")).toBe("next");
    expect(shapeOf("Girls soccer results this season")).toBe("results");
    expect(shapeOf("Who leads boys soccer in goals?")).toBe("leaders");
    expect(shapeOf("Compare Ryo Tanaka and Jack Moriarty")).toBe("compare");
    expect(shapeOf("Who is on the boys soccer roster?")).toBe("roster");
    expect(shapeOf("Who plays for both soccer and track?")).toBe("multi");
    expect(shapeOf("Who's better, Ryo Tanaka or Jack Moriarty?")).toBe("judgment");
    expect(shapeOf("Is Sam Okafor better at soccer or track?")).toBe("judgment");
  });

  it("returns null for questions with no known shape", () => {
    expect(shapeOf("Will Belmont win states?")).toBeNull();
    expect(shapeOf("What's the weather like?")).toBeNull();
  });

  it("extracts the stat and defaults the team from context", () => {
    const p = routeQuestion("Who leads in assists?", index, [{ shape: "record", teamId: ID(2) }]);
    expect(p?.team?.id).toBe(ID(2));
    expect(p?.stat?.key).toBe("assists");
  });

  it("asks which team when none is named and context is empty", () => {
    expect(routeQuestion("When is the next game?", index)?.needsTeam).toBe(true);
  });

  it("flags two teams for one sport as ambiguous", () => {
    expect(routeQuestion("soccer record", index)?.ambiguousTeams).toHaveLength(2);
  });

  it("an entity named in the question overrides context", () => {
    const p = routeQuestion("What about girls basketball record?", index, [{ shape: "record", teamId: ID(1) }]);
    expect(p?.team?.id).toBe(ID(3));
  });

  it("resolves 'their' from context athletes for compare-style follow-ups", () => {
    const p = routeQuestion("Who's better, him or Jack Moriarty?", index, [{ shape: "leaders", athleteIds: [ID(11)] }]);
    expect(p?.shape).toBe("judgment");
    expect(p?.athletes.map((a) => a.id)).toEqual([ID(12), ID(11)]);
  });

  it("treats one athlete plus a stat word as a leaders question", () => {
    expect(shapeOf("How many goals has Ryo Tanaka scored?")).toBe("leaders");
  });
});

describe("classifier output is re-checked in code", () => {
  it("accepts a known shape with names from the index", () => {
    const p = parsedFromClassifier({ shape: "leaders", team: "boys soccer", stat: "goals" }, index);
    expect(p?.shape).toBe("leaders");
    expect(p?.team?.id).toBe(ID(1));
    expect(p?.stat?.key).toBe("goals");
  });

  it("treats an unknown shape as none", () => {
    expect(parsedFromClassifier({ shape: "prediction" }, index)).toBeNull();
  });

  it("drops an unknown name and an unknown stat", () => {
    const p = parsedFromClassifier({ shape: "leaders", team: "boys soccer", stat: "touchdowns", athletes: ["Nobody Here"] }, index);
    expect(p?.stat).toBeNull();
    expect(p?.athletes).toEqual([]);
  });

  it("marks a team-shaped result with no team as needing one", () => {
    expect(parsedFromClassifier({ shape: "record" }, index)?.needsTeam).toBe(true);
  });
});

describe("follow-up chips", () => {
  it("only offers chips the router can answer", () => {
    const team = index.data.teams[0]!;
    const chips = finalizeChips(
      [...candidateChips({ shape: "record", team, judgmentAvailable: true }, index), "Will we win states?"],
      index,
      { shape: "record", teamId: team.id },
      true,
    );
    expect(chips.length).toBeGreaterThan(0);
    expect(chips.length).toBeLessThanOrEqual(3);
    for (const c of chips) expect(routeQuestion(c, index, [{ shape: "record", teamId: team.id }])).not.toBeNull();
    expect(chips).not.toContain("Will we win states?");
  });

  it("drops judgment chips when judgment is unavailable", () => {
    const [a, c] = index.data.athletes;
    const raw = candidateChips({ shape: "compare", team: index.data.teams[0], athletes: [a!, c!], judgmentAvailable: true }, index);
    expect(raw.some((x) => /better/.test(x))).toBe(true);
    expect(finalizeChips(raw, index, null, false).some((x) => /better/.test(x))).toBe(false);
    expect(filterChips(raw, index, false).some((x) => /better/.test(x))).toBe(false);
  });
});

describe("fall-through log masking", () => {
  it("replaces athlete, team and opponent names with placeholders", () => {
    const masked = maskQuestion("Will Ryo Tanaka beat Watertown at boys soccer?", index)!;
    expect(masked).not.toMatch(/Ryo|Tanaka|Watertown/);
    expect(masked).toContain("[athlete]");
    expect(masked).toContain("[opponent]");
  });

  it("masks unknown capitalized words", () => {
    expect(maskQuestion("Is Zorblax any good?", index)).not.toContain("Zorblax");
  });

  it("drops the text entirely when masking is uncertain", () => {
    expect(maskQuestion("call me at 6175551234", index)).toBeNull();
    expect(maskQuestion("email a@b.com", index)).toBeNull();
  });
});

describe("follow-up context shape check", () => {
  it("keeps at most 3 entries and 5 ids, and drops malformed ones", () => {
    const ctx = shapeContext([
      { shape: "record", teamId: ID(1) },
      { shape: "nope", teamId: ID(1) },
      { shape: "leaders", athleteIds: [ID(11), ID(12), ID(13), ID(14), ID(15), ID(16), "bad"] },
      { shape: "record", teamId: "not-a-uuid" },
      { shape: "results", teamId: ID(2) },
    ]);
    // only the first 3 items are considered; the one with a bad shape is dropped
    expect(ctx).toHaveLength(2);
    expect(ctx[1]?.athleteIds).toHaveLength(5);
  });

  it("ignores a non-array context", () => {
    expect(shapeContext("x")).toEqual([]);
    expect(shapeContext(null)).toEqual([]);
  });
});
