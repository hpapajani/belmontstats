import type { StatShape } from "@/config/school.config";

export type FieldDescriptor =
  | { kind: "number"; name: string; label: string }
  | { kind: "select"; name: string; label: string; options: readonly string[] }
  | { kind: "text"; name: string; label: string };

/** Shapes with a fixed, flat set of per-athlete fields — trackAndField uses a repeating events UI instead (event-fields.tsx). */
export const FLAT_SHAPE_FIELDS: Partial<Record<StatShape, FieldDescriptor[]>> =
  {
    invasion: [
      { kind: "number", name: "goals", label: "Goals" },
      { kind: "number", name: "assists", label: "Assists" },
      { kind: "number", name: "shots", label: "Shots" },
      { kind: "number", name: "saves", label: "Saves" },
    ],
    volleyball: [
      { kind: "number", name: "kills", label: "Kills" },
      { kind: "number", name: "assists", label: "Assists" },
      { kind: "number", name: "digs", label: "Digs" },
      { kind: "number", name: "aces", label: "Aces" },
      { kind: "number", name: "blocks", label: "Blocks" },
    ],
    diamond: [
      { kind: "number", name: "atBats", label: "At Bats" },
      { kind: "number", name: "hits", label: "Hits" },
      { kind: "number", name: "runs", label: "Runs" },
      { kind: "number", name: "rbis", label: "RBIs" },
      { kind: "number", name: "walks", label: "Walks" },
      { kind: "number", name: "strikeouts", label: "Strikeouts" },
    ],
    basketball: [
      { kind: "number", name: "points", label: "Points" },
      { kind: "number", name: "rebounds", label: "Rebounds" },
      { kind: "number", name: "assists", label: "Assists" },
      { kind: "number", name: "steals", label: "Steals" },
      { kind: "number", name: "blocks", label: "Blocks" },
      { kind: "number", name: "turnovers", label: "Turnovers" },
      { kind: "number", name: "fouls", label: "Fouls" },
    ],
    rugby: [
      { kind: "number", name: "tries", label: "Tries" },
      { kind: "number", name: "conversions", label: "Conversions" },
      { kind: "number", name: "penaltyGoals", label: "Penalty Goals" },
    ],
    crossCountry: [
      { kind: "number", name: "timeSeconds", label: "Time (seconds)" },
      { kind: "number", name: "place", label: "Place" },
    ],
    tennis: [
      {
        kind: "select",
        name: "matchResult",
        label: "Result",
        options: ["win", "loss"],
      },
      { kind: "number", name: "setsWon", label: "Sets Won" },
      { kind: "number", name: "setsLost", label: "Sets Lost" },
    ],
  };

export type ShotOutcome = "goal" | "on_target" | "off_target" | "blocked";

export interface ShotMarker {
  id: string;
  athleteId: string; // athlete UUID or "unattributed"
  athleteName: string;
  jerseyNumber?: number | null;
  x: number; // percentage 0 - 100
  y: number; // percentage 0 - 100
  outcome: ShotOutcome;
  period?: string;
  createdAt: number;
}

export const HOCKEY_INFRACTIONS = [
  "Tripping",
  "Slashing",
  "Roughing",
  "High-Sticking",
  "Hooking",
  "Cross-Checking",
  "Boarding",
  "Interference",
  "Misconduct",
  "Other",
] as const;

export const TENNIS_FLIGHTS = [
  "1st Singles",
  "2nd Singles",
  "3rd Singles",
  "1st Doubles",
  "2nd Doubles",
  "Exhibition",
] as const;

/**
 * Derives athlete Goals, Shots, and SOG dynamically from shot markers
 */
export function deriveShooterStats(markers: ShotMarker[]): Record<
  string,
  { goals: number; shots: number; shotsOnGoal: number }
> {
  const byAthlete: Record<string, { goals: number; shots: number; shotsOnGoal: number }> = {};

  for (const m of markers) {
    const current = byAthlete[m.athleteId] ?? { goals: 0, shots: 0, shotsOnGoal: 0 };
    current.shots += 1;
    if (m.outcome === "goal") {
      current.goals += 1;
      current.shotsOnGoal += 1;
    } else if (m.outcome === "on_target") {
      current.shotsOnGoal += 1;
    }
    byAthlete[m.athleteId] = current;
  }

  return byAthlete;
}

/**
 * Calculates diamond batting average string (e.g. .333 or .--- if 0 AB)
 */
export function computeBattingAverage(hits: number, atBats: number): string {
  if (atBats === 0) return ".---";
  return (hits / atBats).toFixed(3).replace(/^0\./, ".");
}

/**
 * Calculates volleyball total points (kills + aces + blocks)
 */
export function computeVolleyballPoints(kills: number, aces: number, blocks: number): number {
  return kills + aces + blocks;
}
