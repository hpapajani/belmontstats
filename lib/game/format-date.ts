const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

function ordinal(day: number): string {
  const mod100 = day % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${day}th`;
  switch (day % 10) {
    case 1: return `${day}st`;
    case 2: return `${day}nd`;
    case 3: return `${day}rd`;
    default: return `${day}th`;
  }
}

/**
 * Site-wide date format: "November 9th", plus ", 2025" when the year is not the
 * current year. Takes a "YYYY-MM-DD" string (parsed by hand, so no timezone
 * shift). Anything that isn't that shape is returned unchanged.
 */
export function formatDisplayDate(iso: string, now: Date = new Date()): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  if (!m) return iso;
  const year = Number(m[1]);
  const month = MONTHS[Number(m[2]) - 1];
  const day = Number(m[3]);
  if (!month || day < 1 || day > 31) return iso;
  const base = `${month} ${ordinal(day)}`;
  return year === now.getFullYear() ? base : `${base}, ${year}`;
}

/** Compact form for autocomplete: "11/9" this year, "11/9/25" in any other year (no leading zeros on month or day). */
export function formatShortDate(iso: string, now: Date = new Date()): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  if (!m) return iso;
  const base = `${Number(m[2])}/${Number(m[3])}`;
  return Number(m[1]) === now.getFullYear() ? base : `${base}/${m[1]!.slice(2)}`;
}
