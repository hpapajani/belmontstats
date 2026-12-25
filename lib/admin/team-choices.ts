/**
 * Choices for "Add team": one entry per real team (sport + gender), with a plain label such as
 * "Girls Field Hockey". Built from schoolConfig.sports but de-duplicated, so a sport that is
 * listed twice in the config (basketball was) still appears once. Pure, so it is unit tested.
 */
import type { Gender, SportName } from "@/config/school.config";
import { formatSportLabel } from "@/lib/game/labels";
import { getActiveSeasonForDate } from "@/lib/game/labels";

export interface SportOfferingLike {
  sport: SportName;
  genders: Gender[];
  season?: "fall" | "winter" | "spring";
}

export interface TeamChoice {
  /** "soccer:boys", used as the dropdown value. */
  key: string;
  sport: SportName;
  gender: Gender;
  label: string;
  /** The sport's own season when the config knows it. */
  season?: "fall" | "winter" | "spring";
}

export function buildTeamChoices(offerings: readonly SportOfferingLike[]): TeamChoice[] {
  const seen = new Map<string, TeamChoice>();
  for (const o of offerings) {
    for (const gender of o.genders) {
      const key = `${o.sport}:${gender}`;
      const existing = seen.get(key);
      if (existing) {
        if (!existing.season && o.season) existing.season = o.season;
        continue;
      }
      seen.set(key, { key, sport: o.sport, gender, label: formatSportLabel(o.sport, gender), season: o.season });
    }
  }
  return [...seen.values()].sort((a, b) => a.label.localeCompare(b.label));
}

/**
 * The season (and its "year" as the season code expects it) to pre-fill today.
 * Winter is labelled by its STARTING year, so in January to March the winter season started last year.
 */
export function defaultSeason(now: Date = new Date()): { seasonType: "fall" | "winter" | "spring"; year: number } {
  const seasonType = getActiveSeasonForDate(now);
  const year = now.getFullYear();
  return { seasonType, year: seasonType === "winter" && now.getMonth() < 6 ? year - 1 : year };
}
