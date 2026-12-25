/**
 * Small display helpers for the admin screens. Everything is shown in the
 * SCHOOL's time zone (config/school.config.ts), never the server's or UTC.
 */
import { schoolConfig } from "@/config/school.config";
import { todayIso, addDaysIso } from "@/lib/game/effective-status";

const TZ = schoolConfig.timeZone;

/** "4:12 PM" */
export function formatClock(d: Date): string {
  return new Intl.DateTimeFormat("en-US", { timeZone: TZ, hour: "numeric", minute: "2-digit" }).format(d);
}

/** The school-zone calendar date ("YYYY-MM-DD") of a moment. */
export function schoolDateOf(d: Date): string {
  return todayIso(d);
}

/** "Dec 9" from "2026-12-09" (calendar math only, no zone shifting). */
export function formatShortDay(iso: string): string {
  const d = new Date(`${iso}T12:00:00Z`);
  return new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "short", day: "numeric" }).format(d);
}

/** "Sat Dec 13" */
export function formatWeekdayDay(iso: string): string {
  const d = new Date(`${iso}T12:00:00Z`);
  // en-US prints "Sun, Dec 13"; the admin style drops the comma: "Sun Dec 13".
  return new Intl.DateTimeFormat("en-US", { timeZone: "UTC", weekday: "short", month: "short", day: "numeric" }).format(d).replace(",", "");
}

/**
 * "Today 7:00 AM", "Yesterday 7:00 AM", "Tomorrow 7:00 AM" or "Dec 10, 7:00 AM".
 * `now` is a parameter only so tests can pretend it is a different time.
 */
export function formatWhen(d: Date | null, now: Date = new Date()): string {
  if (!d) return "Never";
  const day = schoolDateOf(d);
  const today = todayIso(now);
  const time = formatClock(d);
  if (day === today) return `Today ${time}`;
  if (day === addDaysIso(today, -1)) return `Yesterday ${time}`;
  if (day === addDaysIso(today, 1)) return `Tomorrow ${time}`;
  return `${formatShortDay(day)}, ${time}`;
}

/** "72–64" (en dash), or "—" when either score is missing. */
export function formatScore(team: number | null | undefined, opp: number | null | undefined): string {
  if (team == null || opp == null) return "—";
  return `${team}–${opp}`;
}

/** "6:30 PM" from "18:30" or "6:30 PM"; unknown shapes come back unchanged. Empty -> "". */
export function formatStartTime(raw: string | null | undefined): string {
  if (!raw) return "";
  const m24 = /^(\d{1,2}):(\d{2})$/.exec(raw.trim());
  if (m24) {
    const h = Number(m24[1]);
    const suffix = h >= 12 ? "PM" : "AM";
    return `${h % 12 === 0 ? 12 : h % 12}:${m24[2]} ${suffix}`;
  }
  return raw.trim();
}

/** Converts "6:30 PM" or "18:30" to "18:30" (the one format stored; what <input type=time> produces). */
export function normalizeStartTime(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const t = raw.trim();
  if (/^\d{1,2}:\d{2}$/.test(t)) return t.padStart(5, "0");
  const m = /^(\d{1,2}):(\d{2})\s*(AM|PM)$/i.exec(t);
  if (m) {
    let h = Number(m[1]) % 12;
    if (m[3]!.toUpperCase() === "PM") h += 12;
    return `${String(h).padStart(2, "0")}:${m[2]}`;
  }
  return t; // unknown free text: keep what was typed rather than lose it
}
