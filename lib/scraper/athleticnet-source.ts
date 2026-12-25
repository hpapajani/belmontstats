import type { ExternalStatSource } from "./types";

/**
 * Athletic.net source for cross country, indoor track and outdoor track.
 *
 * STATUS: NOT IMPLEMENTED YET. This replaces the deleted MileSplit scraper.
 *
 * Why it is a placeholder: Athletic.net publishes no official public API or
 * documentation, and (checked 2026-12-12) it answered our honest
 * "BelmontStatsBot" request with HTTP 403 (access refused). Which endpoints
 * exist, what JSON they return, and whether automated access is allowed must
 * be confirmed first. This project's rule (legal audit T1.9/T1.10) is that
 * scrapers identify themselves honestly and obey robots.txt, so we do not
 * guess at endpoints or disguise the bot.
 *
 * What to fill in once access is confirmed (the rest of the pipeline is
 * already wired and expects exactly this shape):
 *   1. Read `teamSourceUrl` (config/school.config.ts `athleticNetTeamUrl`)
 *      to get Belmont's Athletic.net team id and season year.
 *   2. Fetch that team's meets and results through `politeFetch`.
 *   3. Return one `ExternalStatResult` per meet date (see ./types.ts),
 *      keeping only Belmont athletes of the requested gender.
 *
 * Until then `fetchResults` throws, and `run-sync.ts` skips every team whose
 * `athleticNetTeamUrl` is still null, so nothing calls this by accident.
 */
export const athleticNetSource: ExternalStatSource = {
  async fetchResults() {
    throw new Error(
      "Athletic.net source is not implemented yet: confirm its API and access rules first (see lib/scraper/athleticnet-source.ts).",
    );
  },
};
