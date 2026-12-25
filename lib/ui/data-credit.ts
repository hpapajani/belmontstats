import type { SportName } from "@/config/school.config";

/**
 * Legal audit T1.11 (finding F7): a short "where this data comes from" line
 * shown under a team's schedule. Giving the source credit is part of being a
 * good neighbour to the sites we read public schedules and results from.
 *
 *  - Running sports (cross country, track) get meet results from Athletic.net.
 *  - Every other sport gets its schedule and scores from MaxPreps.
 */
export function dataCreditFor(sport: SportName): string | null {
  switch (sport) {
    case "cross_country":
    case "track":
    case "outdoor_track":
      return "Meet data: Athletic.net";
    default:
      return "Schedule data: MaxPreps";
  }
}
