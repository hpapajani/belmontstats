/**
 * Turns the list of live "events" (every tap the crew made) into per-athlete
 * totals that match the tables the public box score reads.
 *
 * This file is PURE: it never touches the database, so it is easy to test.
 * In Python terms it is like a function that takes a list of dicts and
 * returns a list of summed-up dicts.
 *
 * Example: events = [{athlete: "A", type: "goal"}, {athlete: "A", type: "on_target"}]
 *   -> A has goals=1, shots=2 (a goal also counts as a shot).
 */
import type { StatShape } from "@/config/school.config";
import type { StatSubmissionInput } from "./stat-shapes";
import { type Counts } from "@/config/live-actions";

/** The few fields of an event the totals need. Deleted (undone) events are ignored. */
export interface LiveEventLike {
  athleteId: string | null; // null = "Unknown player"
  type: string;
  deletedAt?: Date | string | null;
}

/** The four shot outcomes that count as a shot. */
const SHOT_TYPES = ["goal", "on_target", "off_target", "blocked"] as const;

/**
 * Counts each action per player: Map { athleteId -> { goal: 2, assist: 1 } }.
 * Skips events that were undone (deletedAt set).
 */
export function countByAthlete(events: readonly LiveEventLike[]): Map<string | null, Counts> {
  const byAthlete = new Map<string | null, Counts>();
  for (const e of events) {
    if (e.deletedAt) continue; // an undone play never counts
    const counts = byAthlete.get(e.athleteId) ?? {};
    counts[e.type] = (counts[e.type] ?? 0) + 1;
    byAthlete.set(e.athleteId, counts);
  }
  return byAthlete;
}

const sum = (counts: Counts, keys: readonly string[]) => keys.reduce((total, k) => total + (counts[k] ?? 0), 0);

/**
 * Soccer, field hockey, lacrosse and ice hockey publish four numbers per player.
 * These are the SAME rules the old entry form used (deriveShooterStats): every
 * shot marker is one shot, and a goal is also a shot on goal.
 */
function invasionFields(c: Counts) {
  return {
    goals: c.goal ?? 0,
    assists: c.assist ?? 0,
    shots: sum(c, SHOT_TYPES),
    saves: c.save ?? 0,
  };
}

/**
 * Basketball publishes seven numbers per player.
 * Points = 1 per free throw + 2 per two + 3 per three.
 * Fouls count personal fouls AND flagrant fouls (a flagrant is a personal foul);
 * technical fouls and ejections stay in the event log only.
 */
function basketballFields(c: Counts) {
  return {
    points: (c.pts1 ?? 0) + 2 * (c.pts2 ?? 0) + 3 * (c.pts3 ?? 0),
    rebounds: c.reb ?? 0,
    assists: c.ast ?? 0,
    steals: c.stl ?? 0,
    blocks: c.blk ?? 0,
    turnovers: c.tov ?? 0,
    fouls: (c.foul ?? 0) + (c.flagrant ?? 0),
  };
}

/**
 * One player's action counts -> the numbers the box score publishes for that sport.
 * The post-game form uses this too, so live tracking and the post-game form always agree.
 */
export function statFieldsFromCounts(shape: StatShape, counts: Counts): Record<string, number> {
  if (shape === "basketball") return basketballFields(counts);
  if (shape === "invasion") return invasionFields(counts);
  throw new Error(`No stat fields for the "${shape}" stat shape`);
}

/**
 * Builds the list that the existing publish code (buildStatRows) already understands:
 * [{ athleteId, statFields: {...} }, ...]. Reusing that code means the same
 * validation protects live tracking and the old forms.
 *
 * Only real players get a row. Plays by "Unknown player" (athleteId null) have no
 * athlete to attach to, so they are left out of the published rows (same as the
 * old forms did).
 */
export function deriveStatSubmissions(shape: StatShape, events: readonly LiveEventLike[]): StatSubmissionInput[] {
  const fieldsFor = shape === "basketball" ? basketballFields : shape === "invasion" ? invasionFields : null;
  if (!fieldsFor) {
    throw new Error(`Live tracking does not support the "${shape}" stat shape`);
  }
  const submissions: StatSubmissionInput[] = [];
  for (const [athleteId, counts] of countByAthlete(events)) {
    if (athleteId === null) continue;
    submissions.push({ athleteId, statFields: fieldsFor(counts) });
  }
  return submissions;
}
