import { and, eq, isNull } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { athlete, game } from "@/schema";
import { gameStatTrackField } from "@/schema/stats/track-field";
import { compareEvents, formatEventName } from "@/lib/game/marks";

/** One athlete's (or relay team's) mark in an event. */
export interface LeaderMark {
  /** Who set it: one name, or the runners of a relay. */
  names: string[];
  /** Athlete id for a link, or null for relays (several runners). */
  athleteId: string | null;
  value: number;
  gameId: string;
}

export interface EventLeaders {
  eventName: string; // already short, e.g. "100m"
  resultType: "time" | "distance";
  /** Best mark first. At most two: the leader and the runner-up. */
  top: LeaderMark[];
}

/**
 * The season's best two marks in every event for one team (a team is one
 * sport + gender + season, so this is "Boys outdoor track 2026").
 * "Best" means lowest for times and highest for distances. Each athlete
 * counts once per event, using their best mark. Hidden athletes are left out.
 */
export async function getTeamEventLeaders(
  teamId: string,
): Promise<EventLeaders[]> {
  const rows = await db
    .select({
      athleteId: athlete.id,
      firstName: athlete.firstName,
      lastName: athlete.lastName,
      eventName: gameStatTrackField.eventName,
      resultType: gameStatTrackField.resultType,
      value: gameStatTrackField.resultValue,
      gameId: game.id,
    })
    .from(gameStatTrackField)
    .innerJoin(game, eq(gameStatTrackField.gameId, game.id))
    .innerJoin(athlete, eq(gameStatTrackField.athleteId, athlete.id))
    .where(
      and(
        eq(game.teamId, teamId),
        isNull(game.deletedAt),
        eq(athlete.isHidden, false),
      ),
    );

  // event label -> candidate marks (a Map is Python's dict)
  const byEvent = new Map<
    string,
    { resultType: "time" | "distance"; marks: Map<string, LeaderMark> }
  >();
  for (const r of rows) {
    const label = formatEventName(r.eventName);
    const isRelay = /Relay$/i.test(label);
    const group = byEvent.get(label) ?? {
      resultType: r.resultType,
      marks: new Map<string, LeaderMark>(),
    };
    byEvent.set(label, group);
    const name = `${r.firstName} ${r.lastName}`;
    // Individuals: one entry per athlete. Relays: one entry per team result
    // (same meet + same time), collecting all four runners' names.
    const key = isRelay ? `${r.gameId}|${r.value}` : r.athleteId;
    const existing = group.marks.get(key);
    if (!existing) {
      group.marks.set(key, {
        names: [name],
        athleteId: isRelay ? null : r.athleteId,
        value: r.value,
        gameId: r.gameId,
      });
    } else if (isRelay) {
      existing.names.push(name);
    } else if (
      r.resultType === "time" ? r.value < existing.value : r.value > existing.value
    ) {
      existing.value = r.value; // athlete's better mark replaces the old one
      existing.gameId = r.gameId;
    }
  }

  return [...byEvent.entries()]
    .map(([eventName, g]) => ({
      eventName,
      resultType: g.resultType,
      top: [...g.marks.values()]
        .sort((a, b) =>
          g.resultType === "time" ? a.value - b.value : b.value - a.value,
        )
        .slice(0, 2),
    }))
    .sort(compareEvents);
}
