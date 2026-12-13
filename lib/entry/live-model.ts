/**
 * The live screen's shared model: what a "play" is, and the box score columns.
 * Pure functions (no React), so they are easy to test.
 */
import { cardStatus, type CardStatus, type Counts, type LiveSport } from "@/config/live-actions";

/** One play as the screen knows it (the server's event, or one still waiting on the phone). */
export interface Play {
  id: string;
  athleteId: string | null; // null = Unknown player
  type: string;
  x: number | null;
  y: number | null;
  occurredAt: string;
  contributorName: string;
}

/** How many of each action one player has: { goal: 2, assist: 1 }. */
export const countsFor = (plays: readonly Play[], athleteId: string | null): Counts => {
  const counts: Counts = {};
  for (const p of plays) if (p.athleteId === athleteId) counts[p.type] = (counts[p.type] ?? 0) + 1;
  return counts;
};

export const cardStatusFor = (sport: LiveSport, plays: readonly Play[], athleteId: string | null): CardStatus =>
  athleteId === null ? "none" : cardStatus(sport, countsFor(plays, athleteId));

export interface BoxColumn {
  abbr: string;
  label: string;
  value: (c: Counts) => number;
}
const n = (c: Counts, ...keys: string[]) => keys.reduce((total, k) => total + (c[k] ?? 0), 0);
const SHOTS = ["goal", "on_target", "off_target", "blocked"];

/** The box score columns on the live screen. Totals always come from the plays, never typed in. */
export const BOX_COLUMNS: Record<LiveSport, BoxColumn[]> = {
  soccer: [
    { abbr: "G", label: "Goals", value: (c) => n(c, "goal") },
    { abbr: "A", label: "Assists", value: (c) => n(c, "assist") },
    { abbr: "Sh", label: "Shots", value: (c) => n(c, ...SHOTS) },
    { abbr: "SOG", label: "Shots on goal", value: (c) => n(c, "goal", "on_target") },
    { abbr: "Sv", label: "Saves", value: (c) => n(c, "save") },
    { abbr: "F", label: "Fouls", value: (c) => n(c, "foul") },
    { abbr: "Y", label: "Yellow cards", value: (c) => n(c, "yellow") },
    { abbr: "R", label: "Red cards", value: (c) => n(c, "red") },
  ],
  ice_hockey: [
    { abbr: "G", label: "Goals", value: (c) => n(c, "goal") },
    { abbr: "A", label: "Assists", value: (c) => n(c, "assist") },
    { abbr: "Sh", label: "Shots", value: (c) => n(c, ...SHOTS) },
    { abbr: "SOG", label: "Shots on goal", value: (c) => n(c, "goal", "on_target") },
    { abbr: "Sv", label: "Saves", value: (c) => n(c, "save") },
    { abbr: "PIM", label: "Penalty minutes", value: (c) => 2 * n(c, "minor") + 5 * n(c, "major") },
  ],
  field_hockey: [
    { abbr: "G", label: "Goals", value: (c) => n(c, "goal") },
    { abbr: "A", label: "Assists", value: (c) => n(c, "assist") },
    { abbr: "Sh", label: "Shots", value: (c) => n(c, ...SHOTS) },
    { abbr: "SOG", label: "Shots on goal", value: (c) => n(c, "goal", "on_target") },
    { abbr: "Sv", label: "Saves", value: (c) => n(c, "save") },
    { abbr: "PC", label: "Penalty corners", value: (c) => n(c, "corner") },
    { abbr: "GC", label: "Green cards", value: (c) => n(c, "green") },
    { abbr: "YC", label: "Yellow cards", value: (c) => n(c, "yellow") },
    { abbr: "RC", label: "Red cards", value: (c) => n(c, "red") },
  ],
  lacrosse: [
    { abbr: "G", label: "Goals", value: (c) => n(c, "goal") },
    { abbr: "A", label: "Assists", value: (c) => n(c, "assist") },
    { abbr: "Sh", label: "Shots", value: (c) => n(c, ...SHOTS) },
    { abbr: "SOG", label: "Shots on goal", value: (c) => n(c, "goal", "on_target") },
    { abbr: "Sv", label: "Saves", value: (c) => n(c, "save") },
    { abbr: "GB", label: "Ground balls", value: (c) => n(c, "ground_ball") },
    { abbr: "TO", label: "Turnovers", value: (c) => n(c, "turnover") },
    { abbr: "CT", label: "Caused turnovers", value: (c) => n(c, "caused_turnover") },
    { abbr: "Pen", label: "Penalties", value: (c) => n(c, "penalty") },
  ],
  basketball: [
    { abbr: "PTS", label: "Points", value: (c) => n(c, "pts1") + 2 * n(c, "pts2") + 3 * n(c, "pts3") },
    { abbr: "REB", label: "Rebounds", value: (c) => n(c, "reb") },
    { abbr: "AST", label: "Assists", value: (c) => n(c, "ast") },
    { abbr: "STL", label: "Steals", value: (c) => n(c, "stl") },
    { abbr: "BLK", label: "Blocks", value: (c) => n(c, "blk") },
    { abbr: "TO", label: "Turnovers", value: (c) => n(c, "tov") },
    { abbr: "PF", label: "Personal fouls", value: (c) => n(c, "foul") },
    { abbr: "FL", label: "Flagrant fouls", value: (c) => n(c, "flagrant") },
    { abbr: "TF", label: "Technical fouls", value: (c) => n(c, "tech") },
  ],
};
