/**
 * Plain-language names for a game, used in titles, confirmations and the crew message.
 * Pure functions (no React, no database) so they are easy to test.
 */
import { formatShortDay, formatStartTime, formatWeekdayDay } from "@/lib/admin/format";
import { formatOpponentName } from "@/lib/game/labels";

interface LabelInput {
  team: string;
  opponent: string;
  date: string;
  startTime?: string | null;
  eventName?: string | null;
}

/** "Boys Soccer vs Weston", or "Girls Track: Middlesex Relays" for a meet. */
export function gameTitle(g: LabelInput): string {
  const opp = formatOpponentName(g.opponent);
  if (g.eventName) {
    return opp && opp !== g.eventName ? `${g.team}: ${g.eventName} (${opp})` : `${g.team}: ${g.eventName}`;
  }
  return `${g.team} vs ${opp}`;
}

/** "Boys Soccer vs Weston, Dec 13" (used to name the exact item in confirmations). */
export function gameTitleWithDay(g: LabelInput): string {
  return `${gameTitle(g)}, ${formatShortDay(g.date)}`;
}

/** "Boys Soccer vs Weston · Sat Dec 13 · 4:00 PM" (dialog titles). */
export function gameFullTitle(g: LabelInput): string {
  const time = formatStartTime(g.startTime);
  return [gameTitle(g), formatWeekdayDay(g.date), time].filter(Boolean).join(" · ");
}

/**
 * The text a stat crew gets. Ready to paste into a text message: what, when, where to go, the code.
 * `origin` is the site address (for example "https://belmontstats.com").
 */
export function crewMessage(g: LabelInput & { gameId: string }, pin: string, origin: string): string {
  const time = formatStartTime(g.startTime);
  const when = [formatWeekdayDay(g.date), time].filter(Boolean).join(", ");
  return `${gameTitle(g)}, ${when}.\nEnter stats: ${origin}/entry/${g.gameId}\nAccess code: ${pin}`;
}

/** "482913" -> "482 913" (groups of three are easier to read aloud and to copy by eye). */
export function groupCode(pin: string): string {
  return pin.length === 6 ? `${pin.slice(0, 3)} ${pin.slice(3)}` : pin;
}
