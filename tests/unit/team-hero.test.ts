import { describe, expect, it } from "vitest";
import {
  describeInheritedHero,
  resolveTeamHero,
  type TeamHeroCandidate,
} from "@/lib/ui/team-hero";

function season(
  year: number,
  desktop: string | null = null,
  mobile: string | null = null,
): TeamHeroCandidate {
  return {
    seasonId: `s${year}`,
    seasonLabel: String(year),
    seasonStart: `${year}-09-01`,
    heroDesktopUrl: desktop,
    heroMobileUrl: mobile,
  };
}

describe("resolveTeamHero", () => {
  const candidates = [
    season(2023),
    season(2024, "d24", "m24"),
    season(2025),
    season(2026, "d26", "m26"),
    season(2027),
  ];

  it("uses the season's own image first", () => {
    const hero = resolveTeamHero("soccer", "boys", "s2024", candidates);
    expect(hero).toMatchObject({ desktop: "d24", mobile: "m24", source: "own" });
    expect(describeInheritedHero(hero)).toBeNull();
  });

  it("prefers the nearest future season over the past", () => {
    const hero = resolveTeamHero("soccer", "boys", "s2025", candidates);
    expect(hero).toMatchObject({ desktop: "d26", source: "future", sourceSeasonLabel: "2026" });
    expect(describeInheritedHero(hero)).toBe("Not set. Showing the 2026 background");
  });

  it("falls back to the nearest past season when nothing later has one", () => {
    const hero = resolveTeamHero("soccer", "boys", "s2027", candidates);
    expect(hero).toMatchObject({ desktop: "d26", source: "past", sourceSeasonLabel: "2026" });
  });

  it("uses the next season's image for an earlier season", () => {
    const hero = resolveTeamHero("soccer", "boys", "s2023", candidates);
    expect(hero).toMatchObject({ desktop: "d24", source: "future" });
  });

  it("falls back to the static default when no season has an image", () => {
    const hero = resolveTeamHero("soccer", "boys", "s2025", [season(2025), season(2026)]);
    expect(hero).toMatchObject({
      desktop: "/images/teams/soccer-boys-header.webp",
      source: "default",
      sourceSeasonLabel: null,
    });
    expect(describeInheritedHero(hero)).toBe("Not set. Showing the default background");
  });

  it("reuses the desktop image when the mobile crop is missing", () => {
    const hero = resolveTeamHero("soccer", "boys", "s2025", [season(2025), season(2026, "d26", null)]);
    expect(hero.mobile).toBe("d26");
  });

  it("returns the default when the current season is not in the list", () => {
    const hero = resolveTeamHero("tennis", "girls", "missing", candidates);
    expect(hero.source).toBe("default");
  });
});
