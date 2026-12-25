/**
 * Parsing and checking ONE line of a bulk roster paste. Pure (no database, no React), so the
 * browser's preview table and the server's real import use exactly the same rules and can
 * never disagree about which lines are fine.
 *
 * A line is "Name, Grad. year" or "Name, Grad. year, Number", for example "Sarah Chen,2027,7".
 */
export interface ParsedBulkLine {
  ok: true;
  firstName: string;
  lastName: string;
  classYear: number;
  jerseyNumber: number | null;
}
export interface RejectedBulkLine {
  ok: false;
  reason: string;
}

/** Same window the server enforces for graduation years: this year - 60 to this year + 10. */
export function classYearWindow(now: Date = new Date()): { min: number; max: number } {
  const year = now.getUTCFullYear();
  return { min: year - 60, max: year + 10 };
}

export function parseBulkLine(line: string, now: Date = new Date()): ParsedBulkLine | RejectedBulkLine {
  const parts = line.split(",").map((p) => p.trim());
  if (parts.length < 2 || parts.length > 3) {
    return { ok: false, reason: 'Expected "Name,ClassYear" or "Name,ClassYear,Number"' };
  }
  const [namePart, classYearPart, jerseyPart] = parts as [string, string, string?];
  const spaceIndex = namePart.lastIndexOf(" ");
  if (spaceIndex === -1) {
    return { ok: false, reason: "Name must include first and last name" };
  }
  const firstName = namePart.slice(0, spaceIndex).trim();
  const lastName = namePart.slice(spaceIndex + 1).trim();
  const classYear = Number(classYearPart);
  let jerseyNumber: number | null = null;
  if (jerseyPart !== undefined && jerseyPart.length > 0) {
    jerseyNumber = Number(jerseyPart);
    if (!Number.isInteger(jerseyNumber)) {
      return { ok: false, reason: "Jersey number must be a whole number" };
    }
  }
  if (firstName.length === 0 || lastName.length === 0) {
    return { ok: false, reason: "Name required" };
  }
  const { min, max } = classYearWindow(now);
  if (!Number.isInteger(classYear) || classYear < min || classYear > max) {
    return { ok: false, reason: `Enter a graduation year between ${min} and ${max}` };
  }
  return { ok: true, firstName, lastName, classYear, jerseyNumber };
}
