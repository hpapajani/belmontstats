import { normalize } from "./name-index";

/**
 * Track and field events: matching a question's wording ("55m
 * dash", "55 meter", "shot put") to the real event names stored with results,
 * and turning "last year" into a school-year window. Pure, so it is unit tested.
 */

/** "fastest", "longest", "best time", "who ran/threw/jumped/swam". */
export const PERFORMANCE_WORDS =
  /\b(fastest|quickest|slowest|longest|farthest|furthest|highest|best (time|mark|throw|jump|dive|result|performance)|top (time|mark|throw|jump|result|performance)|personal record|record holder|who (had|has|ran|threw|jumped|swam|dove|holds?|set|won))\b/i;

const STOP = new Set(["dash", "run", "race", "event", "the", "in", "of", "a", "an", "m"]);

/** Tokens of an event name or of question text, with "55 meter" and "55m" folded to "55m". */
export function eventTokens(text: string): string[] {
  let x = normalize(text);
  // "55 meter(s)", "55 m", "55 metre" -> "55m"; run twice because matches share a space
  for (let i = 0; i < 2; i++) x = x.replace(/ (\d+) (meters|meter|metres|metre|m) /g, " $1m ");
  x = x.replace(/ (one|1) mile /g, " mile ").replace(/ (two|2) miles? /g, " 2 mile ");
  return x
    .trim()
    .split(" ")
    .filter((w) => w.length > 0 && !STOP.has(w));
}

/**
 * Event names (from the data) whose every word appears in the question. When
 * several match ("55m" also fits "55m hurdles" only if hurdles was typed), the
 * most specific group wins.
 */
export function findEvent(text: string, events: readonly string[]): string[] {
  const asked = new Set(eventTokens(text));
  let best: string[] = [];
  let bestSize = 0;
  for (const name of events) {
    const tokens = eventTokens(name);
    if (tokens.length === 0 || !tokens.every((tk) => asked.has(tk))) continue;
    if (tokens.length > bestSize) {
      best = [name];
      bestSize = tokens.length;
    } else if (tokens.length === bestSize) {
      best.push(name);
    }
  }
  return best;
}

export type SeasonWord = "last" | "this" | null;

/** "last year", "last season", "previous year" vs "this year", "this season", "now". */
export function seasonWord(text: string): SeasonWord {
  const t = text.toLowerCase();
  if (/\b(last|previous|prior) (school )?(year|season)\b|\blast winter\b|\blast spring\b|\blast fall\b/.test(t)) return "last";
  if (/\b(this|current) (school )?(year|season)\b/.test(t)) return "this";
  return null;
}

/** The school year (August 1 to July 31) a date falls in, as its starting year. */
export function schoolYearStart(now: Date): number {
  return now.getMonth() >= 7 ? now.getFullYear() : now.getFullYear() - 1;
}

/** `from` inclusive, `to` exclusive, as YYYY-MM-DD, for the school year `yearsBack` before the current one. */
export function schoolYearWindow(now: Date, yearsBack: number): { from: string; to: string; label: string } {
  const y = schoolYearStart(now) - yearsBack;
  return { from: `${y}-08-01`, to: `${y + 1}-08-01`, label: `${y}-${String((y + 1) % 100).padStart(2, "0")}` };
}
