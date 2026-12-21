import { getTeamHeaderImage } from "@/lib/ui/banner";

/** One season's team row for a single sport + gender program. */
export interface TeamHeroCandidate {
  seasonId: string;
  seasonLabel: string;
  /** ISO date (YYYY-MM-DD); orders seasons chronologically. */
  seasonStart: string;
  heroDesktopUrl: string | null;
  heroMobileUrl: string | null;
}

export type TeamHeroSource = "own" | "future" | "past" | "default";

export interface ResolvedTeamHero {
  desktop: string;
  mobile: string;
  source: TeamHeroSource;
  /** Season the image came from; null for the static default. */
  sourceSeasonId: string | null;
  sourceSeasonLabel: string | null;
}

function hasImage(c: TeamHeroCandidate): c is TeamHeroCandidate & { heroDesktopUrl: string } {
  return Boolean(c.heroDesktopUrl);
}

function fromCandidate(
  c: TeamHeroCandidate & { heroDesktopUrl: string },
  source: TeamHeroSource,
): ResolvedTeamHero {
  return {
    desktop: c.heroDesktopUrl,
    mobile: c.heroMobileUrl || c.heroDesktopUrl,
    source,
    sourceSeasonId: c.seasonId,
    sourceSeasonLabel: c.seasonLabel,
  };
}

/**
 * Picks the hero for a season team: its own image, else the nearest LATER
 * season's image, else the nearest EARLIER season's image, else the static
 * default for the sport. `candidates` are all season rows of the same sport
 * and gender (including the current season).
 */
export function resolveTeamHero(
  sport: string,
  gender: string,
  currentSeasonId: string,
  candidates: readonly TeamHeroCandidate[],
): ResolvedTeamHero {
  const current = candidates.find((c) => c.seasonId === currentSeasonId);
  if (current && hasImage(current)) return fromCandidate(current, "own");

  if (current) {
    const withImage = candidates.filter(
      (c): c is TeamHeroCandidate & { heroDesktopUrl: string } =>
        c.seasonId !== currentSeasonId && hasImage(c),
    );
    const future = withImage
      .filter((c) => c.seasonStart > current.seasonStart)
      .sort((a, b) => a.seasonStart.localeCompare(b.seasonStart))[0];
    if (future) return fromCandidate(future, "future");

    const past = withImage
      .filter((c) => c.seasonStart < current.seasonStart)
      .sort((a, b) => b.seasonStart.localeCompare(a.seasonStart))[0];
    if (past) return fromCandidate(past, "past");
  }

  const fallback = getTeamHeaderImage(sport, gender);
  return {
    desktop: fallback,
    mobile: fallback,
    source: "default",
    sourceSeasonId: null,
    sourceSeasonLabel: null,
  };
}

/** Editor label: "Not set. Showing the 2026 background" (null when the team has its own image). */
export function describeInheritedHero(hero: ResolvedTeamHero): string | null {
  if (hero.source === "own") return null;
  if (hero.source === "default") return "Not set. Showing the default background";
  return `Not set. Showing the ${hero.sourceSeasonLabel} background`;
}
