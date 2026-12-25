export type SeasonType = "fall" | "winter" | "spring";

/**
 * Derives a season's label and date window from just its type + a
 * single "year" the admin picks (T035 follow-up, requested mid-
 * implementation) — replaces free-typed label + exact start/end dates.
 * Free-typing all three let an admin create a same-season duplicate
 * Team by accident (e.g. "2026" vs "Fall 2026" don't match FR-020's
 * `(label, seasonType)` dedup key even though they mean the same
 * season) — deriving both from one year input closes that class of bug
 * entirely, not just makes it less likely.
 *
 * Convention (matches scripts/seed-season-teams.ts's hardcoded values
 * for the current rollout year): `year` is fall's/spring's own calendar
 * year, and winter's *starting* calendar year (its label shows both).
 */
export function deriveSeasonLabel(seasonType: SeasonType, year: number): string {
  switch (seasonType) {
    case "fall":
      return `Fall ${year}`;
    case "winter":
      return `Winter ${year}-${String(year + 1).slice(2)}`;
    case "spring":
      return `Spring ${year}`;
  }
}

export function deriveSeasonDates(
  seasonType: SeasonType,
  year: number,
): { startDate: string; endDate: string } {
  switch (seasonType) {
    case "fall":
      return { startDate: `${year}-09-01`, endDate: `${year}-11-15` };
    case "winter":
      return {
        startDate: `${year}-11-16`,
        endDate: `${year + 1}-02-28`,
      };
    case "spring":
      return { startDate: `${year}-03-01`, endDate: `${year}-06-15` };
  }
}
