/**
 * Display helpers for track & field marks (event names, feet-and-inches, PRs).
 *
 * Everything here is a "pure function": it takes values in and gives a value
 * back, with no database or page code. That makes each one easy to test
 * (see tests/unit/marks.test.ts) and reuse on any page.
 */

/**
 * Short, consistent event names, the way track fans write them.
 *   "100 Meter Dash" -> "100m"      "1600 Meter Run" -> "1600m"
 *   "110 Meter Hurdles" -> "110m Hurdles"   "4x400 Relay" -> "4×400m Relay"
 * Names that are already short ("100m", "Long Jump") are returned unchanged.
 * Only the display changes; the database keeps whatever name was imported.
 */
export function formatEventName(raw: string): string {
  let name = raw.trim().replace(/\s+/g, " ");

  // "100 Meters", "100 Meter", "100 metres" -> "100m"
  name = name.replace(/(\d)\s*(?:meters?|metres?)\b/gi, "$1m");
  // "100 m" -> "100m"
  name = name.replace(/(\d)\s+m\b/gi, "$1m");
  // "100m Dash", "1600m Run", "400m Race" -> just "100m" (the word adds nothing)
  name = name.replace(/^(\d+m)\s+(?:dash|run|race)$/i, "$1");
  // Relays: "4x400 Relay", "4 x 400m relay" -> "4×400m Relay"
  name = name.replace(
    /^(\d)\s*[x×]\s*(\d+)m?\s+relay$/i,
    (_match, legs: string, meters: string) => `${legs}×${meters}m Relay`,
  );
  return name;
}

/** Running events first (shortest to longest), then relays, then field events. */
export function eventSortKey(
  eventName: string,
  resultType: "time" | "distance" | undefined,
): [number, number, string] {
  const name = formatEventName(eventName);
  const relay = name.match(/^(\d)×(\d+)m Relay$/i);
  if (relay) return [1, Number(relay[1]) * Number(relay[2]), name];
  const run = name.match(/^(\d+)m/i);
  if (run && resultType !== "distance") return [0, Number(run[1]), name];
  // Anything else timed (mile, 2 mile...) goes with the runs, after the numbered ones
  if (resultType === "time") return [0, 100000, name];
  return [2, 0, name];
}

export function compareEvents(
  a: { eventName: string; resultType?: "time" | "distance" },
  b: { eventName: string; resultType?: "time" | "distance" },
): number {
  const ka = eventSortKey(a.eventName, a.resultType);
  const kb = eventSortKey(b.eventName, b.resultType);
  return ka[0] - kb[0] || ka[1] - kb[1] || ka[2].localeCompare(kb[2]);
}

/**
 * Decimal feet -> feet'inches", e.g. 21.5625 -> 21'6.75", 5.8333 -> 5'10".
 * The database stores distances as decimal feet, so we convert to inches,
 * round to the nearest quarter inch (the finest unit a tape measure marks
 * in a high-school meet), then split into whole feet and leftover inches.
 */
export function formatFeetInches(feet: number): string {
  if (typeof feet !== "number" || isNaN(feet)) return `0'0"`;
  const quarterInches = Math.round(feet * 12 * 4); // total inches, counted in quarters
  const wholeFeet = Math.floor(quarterInches / 48); // 48 quarter-inches per foot
  const inches = (quarterInches - wholeFeet * 48) / 4;
  // Drop useless trailing zeros: 6.50 -> 6.5, 10.00 -> 10
  const inchText = String(Number(inches.toFixed(2)));
  return `${wholeFeet}'${inchText}"`;
}

/** One result, reduced to what a PR check needs. */
export interface PrCandidate {
  /** Same athlete + same event share a key (use athleteId + formatEventName). */
  key: string;
  /** ISO date string, e.g. "2026-04-18". Sorts correctly as plain text. */
  date: string;
  value: number;
  resultType: "time" | "distance";
}

/**
 * Which results are personal records? A mark is a PR when it is strictly
 * better than every EARLIER mark by the same athlete in the same event.
 * (Time: lower is better. Distance: higher is better.) A first-ever mark is
 * not flagged, since there is nothing to beat. Returns the indexes of the
 * PR results in the input array.
 */
export function findPrs(results: PrCandidate[]): Set<number> {
  const prs = new Set<number>();
  results.forEach((r, i) => {
    const better = (a: number, b: number) =>
      r.resultType === "time" ? a < b : a > b;
    let hasEarlier = false;
    let beatsAll = true;
    for (const other of results) {
      if (other === r || other.key !== r.key || other.date >= r.date) continue;
      hasEarlier = true;
      if (!better(r.value, other.value)) beatsAll = false;
    }
    if (hasEarlier && beatsAll) prs.add(i);
  });
  return prs;
}
