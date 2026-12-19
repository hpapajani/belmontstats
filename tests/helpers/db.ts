import { db } from "@/lib/db/client";
import {
  athlete,
  athleteNickname,
  contributionRecord,
  game,
  gamePendingResult,
  gameStatCrossCountry,
  gameStatDiamond,
  gameEvent,
  gameStatBasketball,
  gameStatGolf,
  gameStatInvasion,
  gameStatRugby,
  gameStatTennis,
  gameStatTrackField,
  gameStatVolleyball,
  gameStatWrestling,
  heroSlide,
  mergeLog,
  rateLimitBucket,
  syncRun,
  rosterEntry,
  searchCache,
  season,
  sitePage,
  team,
} from "@/schema";

/** Deletes every table's rows in FK-safe order (TEST-014: each test gets a fresh DB). */
export async function resetDb(): Promise<void> {
  await db.transaction(async (tx) => {
    await tx.delete(contributionRecord);
    await tx.delete(mergeLog);
    await tx.delete(gameEvent);
    await tx.delete(gameStatBasketball);
    await tx.delete(gameStatInvasion);
    await tx.delete(gameStatVolleyball);
    await tx.delete(gameStatDiamond);
    await tx.delete(gameStatCrossCountry);
    await tx.delete(gameStatTrackField);
    await tx.delete(gameStatGolf);
    await tx.delete(gameStatTennis);
    await tx.delete(gameStatWrestling);
    await tx.delete(gameStatRugby);
    await tx.delete(gamePendingResult);
    await tx.delete(rosterEntry);
    await tx.delete(game);
    await tx.delete(athleteNickname);
    await tx.delete(athlete);
    await tx.delete(team);
    await tx.delete(season);
    await tx.delete(rateLimitBucket);
    await tx.delete(syncRun);
    await tx.delete(searchCache);
    await tx.delete(heroSlide);
    await tx.delete(sitePage);
  });
}
