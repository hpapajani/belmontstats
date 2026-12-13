export type GradeOrAlumni =
  | { kind: "grade"; value: number }
  | { kind: "alumni" };

/** Fixed calendar rollover boundary (August 1), resolved in /speckit-clarify. */
const ROLLOVER_MONTH = 7; // 0-indexed: August
const ROLLOVER_DAY = 1;

/**
 * The school year "ending year" for a given date — before August 1 the
 * current school year is (year-1)-year, so it's still treated as ending
 * in `year`; on/after August 1 it's year-(year+1), ending in `year + 1`.
 */
function schoolYearEndingYear(asOfDate: Date): number {
  // UTC getters, not local: dates constructed from a plain "YYYY-MM-DD"
  // string parse as UTC midnight, and this must compute the same result
  // regardless of the server's local timezone.
  const year = asOfDate.getUTCFullYear();
  const rolledOver =
    asOfDate.getUTCMonth() > ROLLOVER_MONTH ||
    (asOfDate.getUTCMonth() === ROLLOVER_MONTH &&
      asOfDate.getUTCDate() >= ROLLOVER_DAY);
  return rolledOver ? year + 1 : year;
}

/**
 * Computes an athlete's current grade (or alumni status) from their
 * graduation year, live at read time — no stored/cached value, no cron.
 * `null` classYear returns `null`; callers fall back to the athlete's
 * stored `grade` column (FR-005).
 */
export function computeGrade(
  classYear: number | null,
  asOfDate: Date,
): GradeOrAlumni | null {
  if (classYear === null) {
    return null;
  }
  const endingYear = schoolYearEndingYear(asOfDate);
  const yearsUntilGraduation = classYear - endingYear;
  if (yearsUntilGraduation < 0) {
    return { kind: "alumni" };
  }
  return { kind: "grade", value: 12 - yearsUntilGraduation };
}
