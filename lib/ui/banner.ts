/**
 * One placeholder banner for any page or band that has no team photo of its
 * own (athlete pages, career pages, the search start screen, teams without a
 * photo). Real team photos are listed in `getTeamHeaderImage`.
 */
export const DEFAULT_BANNER_IMAGE = "/images/team-banner-placeholder.svg";

export function getTeamHeaderImage(sport: string, gender: string): string {
  if (sport === "soccer" && gender === "boys") return "/images/teams/soccer-boys-header.webp";
  if (sport === "soccer" && gender === "girls") return "/images/teams/soccer-girls-header.webp";
  if ((sport === "track" || sport === "outdoor_track") && gender === "boys") return "/images/teams/track-boys-header.webp";
  if ((sport === "track" || sport === "outdoor_track") && gender === "girls") return "/images/teams/track-girls-header.webp";
  return DEFAULT_BANNER_IMAGE;
}
