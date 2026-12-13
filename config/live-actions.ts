/**
 * Live tracking: the ONE list of buttons for every sport.
 *
 * Why one list? The phone screen, the server and the box score all need to
 * agree on what a "Goal" or a "Yellow card" is. If each kept its own copy,
 * they would slowly drift apart (the engineering review called this a
 * "hand-synced list" risk). So everything reads from here instead.
 *
 * In Python terms this is a big dictionary:  { "soccer": [action, action, ...], ... }
 */
import type { SportName } from "./school.config";

/** How a button looks. "primary" is the one loud button (Goal). */
export type ActionStyle = "plain" | "primary" | "yellow" | "red" | "green" | "warn";

export interface LiveAction {
  /** Stored in the database as the event type, e.g. "goal". Never change a key after games exist. */
  key: string;
  /** The text on the button. Two sports can show a different label for the same key ("On target" vs "On goal"). */
  label: string;
  style: ActionStyle;
  /** Shot buttons open the shot placer so the crew can tap where the shot was taken. */
  asksLocation?: boolean;
  /** A player can get at most this many of this action (for example 2 yellow cards). */
  maxPerPlayer?: number;
}

/** The sports that have live tracking. (Baseball, volleyball, tennis etc. keep their post-game forms.) */
export const LIVE_SPORTS = ["soccer", "field_hockey", "lacrosse", "ice_hockey", "basketball"] as const satisfies readonly SportName[];
export type LiveSport = (typeof LIVE_SPORTS)[number];

export function isLiveSport(sport: string): sport is LiveSport {
  return (LIVE_SPORTS as readonly string[]).includes(sport);
}

// The four shot outcomes are shared by every sport that has a shot map.
const SHOTS: LiveAction[] = [
  { key: "goal", label: "Goal", style: "primary", asksLocation: true },
  { key: "on_target", label: "On target", style: "plain", asksLocation: true },
  { key: "off_target", label: "Off target", style: "plain", asksLocation: true },
  { key: "blocked", label: "Blocked", style: "plain", asksLocation: true },
];
// Ice hockey, field hockey and lacrosse call two of them by different names.
const HOCKEY_STYLE_SHOTS: LiveAction[] = [
  SHOTS[0]!,
  { key: "on_target", label: "On goal", style: "plain", asksLocation: true },
  { key: "off_target", label: "Missed", style: "plain", asksLocation: true },
  SHOTS[3]!,
];
// Ejection: soccer already has the Red card, so only the other sports get this button.
const EJECT: LiveAction = { key: "eject", label: "Eject", style: "red", maxPerPlayer: 1 };

export const LIVE_ACTIONS: Record<LiveSport, LiveAction[]> = {
  soccer: [
    ...SHOTS,
    { key: "assist", label: "Assist", style: "plain" },
    { key: "save", label: "Save", style: "plain" },
    { key: "foul", label: "Foul", style: "plain" },
    { key: "yellow", label: "Yellow", style: "yellow", maxPerPlayer: 2 },
    { key: "red", label: "Red", style: "red", maxPerPlayer: 1 },
  ],
  ice_hockey: [
    ...HOCKEY_STYLE_SHOTS,
    { key: "assist", label: "Assist", style: "plain" },
    { key: "save", label: "Save", style: "plain" },
    { key: "minor", label: "Minor", style: "warn" }, // 2 penalty minutes
    { key: "major", label: "Major", style: "warn" }, // 5 penalty minutes
    EJECT,
  ],
  field_hockey: [
    ...HOCKEY_STYLE_SHOTS,
    { key: "assist", label: "Assist", style: "plain" },
    { key: "save", label: "Save", style: "plain" },
    { key: "corner", label: "Corner", style: "plain" }, // penalty corner won
    { key: "green", label: "Green", style: "green" },
    { key: "yellow", label: "Yellow", style: "yellow" },
    { key: "red", label: "Red", style: "red" },
    EJECT,
  ],
  lacrosse: [
    ...HOCKEY_STYLE_SHOTS,
    { key: "assist", label: "Assist", style: "plain" },
    { key: "save", label: "Save", style: "plain" },
    { key: "ground_ball", label: "Ground ball", style: "plain" },
    { key: "turnover", label: "TO", style: "plain" },
    { key: "caused_turnover", label: "Caused TO", style: "plain" },
    { key: "penalty", label: "Penalty", style: "warn" },
    EJECT,
  ],
  basketball: [
    { key: "pts2", label: "+2", style: "primary", asksLocation: true },
    { key: "pts3", label: "+3", style: "primary", asksLocation: true },
    { key: "pts1", label: "+1", style: "primary" }, // free throw: no location
    { key: "miss", label: "Miss", style: "plain", asksLocation: true },
    { key: "reb", label: "Reb", style: "plain" },
    { key: "ast", label: "Ast", style: "plain" },
    { key: "stl", label: "Stl", style: "plain" },
    { key: "blk", label: "Blk", style: "plain" },
    { key: "tov", label: "TO", style: "plain" },
    { key: "foul", label: "Foul", style: "plain", maxPerPlayer: 5 },
    { key: "flagrant", label: "Flagrant", style: "warn", maxPerPlayer: 1 },
    { key: "tech", label: "Tech", style: "warn", maxPerPlayer: 2 },
    EJECT,
  ],
};

/** Looks up one action. Returns undefined for a key that does not exist in that sport (the server rejects those). */
export function findAction(sport: LiveSport, key: string): LiveAction | undefined {
  return LIVE_ACTIONS[sport].find((a) => a.key === key);
}

/** How many of each action one player has: { goal: 2, yellow: 1 }. */
export type Counts = Record<string, number>;

/**
 * Has this player reached the limit for an action (2 yellows, 5 basketball fouls, ...)?
 * The buttons use this to grey out, and the server uses the SAME function to refuse,
 * so a hacked phone cannot skip the limit.
 */
export function atLimit(sport: LiveSport, counts: Counts, key: string): boolean {
  const max = findAction(sport, key)?.maxPerPlayer;
  return max !== undefined && (counts[key] ?? 0) >= max;
}

export type CardStatus = "none" | "yellow" | "red";

/**
 * "red" means EJECTED in every sport. "yellow" means carded but still playing.
 * Soccer: a red card, or a second yellow. Field hockey: a red card or the Eject button.
 * Basketball: a second technical, any flagrant foul, or the Eject button.
 * Ice hockey and lacrosse: only the Eject button.
 */
export function cardStatus(sport: LiveSport, counts: Counts): CardStatus {
  const n = (key: string) => counts[key] ?? 0;
  switch (sport) {
    case "soccer":
      return n("red") >= 1 || n("yellow") >= 2 ? "red" : n("yellow") >= 1 ? "yellow" : "none";
    case "field_hockey":
      return n("red") >= 1 || n("eject") >= 1 ? "red" : n("yellow") >= 1 ? "yellow" : "none";
    case "basketball":
      return n("tech") >= 2 || n("flagrant") >= 1 || n("eject") >= 1 ? "red" : "none";
    case "ice_hockey":
    case "lacrosse":
      return n("eject") >= 1 ? "red" : "none";
  }
}
