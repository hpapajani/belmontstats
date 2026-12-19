import { db } from "@/lib/db/client";
import { athlete, game, rosterEntry, season, team } from "@/schema";
import { hashPin } from "@/lib/auth/hash";
import type { Gender, SportName } from "@/config/school.config";

type GameStatus = import("@/lib/game/effective-status").GameStatus;

export async function seedGame(options: {
  sport: SportName;
  gender: Gender;
  teamId?: string;
  pin?: string;
  gameStatus?: GameStatus;
  pinRevoked?: boolean;
  opponent?: string;
  date?: string;
  seasonType?: "fall" | "winter" | "spring";
  /** Marks the crew code as issued (sets pinIssuedAt), as the admin "Get crew code" button would. */
  codeIssued?: boolean;
}): Promise<{ gameId: string; teamId: string; pin: string }> {
  const pin = options.pin ?? "123456";
  let teamId = options.teamId;
  if (!teamId) {
    const [seasonRow] = await db
      .insert(season)
      .values({
        label: "Test Season",
        startDate: "2020-01-01",
        endDate: "2099-12-31",
        seasonType: options.seasonType ?? "fall",
      })
      .returning();
    const [teamRow] = await db
      .insert(team)
      .values({
        sport: options.sport,
        gender: options.gender,
        seasonId: seasonRow!.id,
      })
      .returning();
    teamId = teamRow!.id;
  }
  const [gameRow] = await db
    .insert(game)
    .values({
      teamId,
      opponent: options.opponent ?? "Test Opponent",
      date: options.date ?? "2026-09-20",
      homeAway: "home",
      pinHash: hashPin(pin),
      pinRevoked: options.pinRevoked ?? false,
      pinIssuedAt: options.codeIssued ? new Date() : null,
      gameStatus: options.gameStatus ?? "scheduled",
    })
    .returning();
  return { gameId: gameRow!.id, teamId, pin };
}

export async function seedAthlete(
  teamId: string,
  overrides?: { firstName?: string; lastName?: string },
): Promise<string> {
  const [athleteRow] = await db
    .insert(athlete)
    .values({
      firstName: overrides?.firstName ?? "Jane",
      lastName: overrides?.lastName ?? "Doe",
    })
    .returning();
  await db.insert(rosterEntry).values({ athleteId: athleteRow!.id, teamId });
  return athleteRow!.id;
}

/** Adds an already-seeded athlete to a second team (multi-sport rollup tests). */
export async function addToRoster(
  athleteId: string,
  teamId: string,
): Promise<void> {
  await db.insert(rosterEntry).values({ athleteId, teamId });
}
