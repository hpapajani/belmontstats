import { and, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { athlete, contributionRecord, rosterEntry, team } from "@/schema";
import { getCurrentTeamIds } from "@/lib/db/current-teams";
import {
  EmptyNameError,
  InvalidClassYearError,
  InvalidGradeError,
  RecordNotFoundError,
} from "@/lib/errors";
import { safeRevalidatePath } from "@/lib/cache/revalidate";
import { formatSportLabel } from "@/lib/game/labels";
import { computeGrade } from "@/lib/athlete/grade";
import type { SportName } from "@/config/school.config";

export interface AdminRosterEntry {
  athleteId: string;
  firstName: string;
  lastName: string;
  /** null grade with isAlumnus=false and classYear=null means "not yet migrated, no data." */
  grade: number | null;
  isAlumnus: boolean;
  classYear: number | null;
  jerseyNumber: number | null;
  /** Legal audit T1.6: true = the athlete is hidden from the whole public site. */
  isHidden: boolean;
}

/**
 * Admin roster screen's per-team list (T021) — includes jerseyNumber,
 * unlike the public roster projection. `grade` is the live-computed value
 * (003-v3-roadmap/class-year-alumni-model FR-002/FR-004) when `classYear`
 * is set, falling back to the stored `grade` column otherwise (FR-005) —
 * so this list always shows an athlete's current status "at a glance"
 * (SC-004), not just what was typed in at creation time.
 */
export async function getTeamRosterForAdmin(
  teamId: string,
): Promise<AdminRosterEntry[]> {
  const rows = await db
    .select({
      athleteId: athlete.id,
      firstName: athlete.firstName,
      lastName: athlete.lastName,
      grade: athlete.grade,
      classYear: athlete.classYear,
      jerseyNumber: rosterEntry.jerseyNumber,
      isHidden: athlete.isHidden,
    })
    .from(rosterEntry)
    .innerJoin(athlete, eq(rosterEntry.athleteId, athlete.id))
    .where(eq(rosterEntry.teamId, teamId))
    .orderBy(athlete.lastName, athlete.firstName);

  const today = new Date();
  return rows.map((row) => {
    const computed = computeGrade(row.classYear, today);
    if (computed === null) {
      return { ...row, grade: row.grade, isAlumnus: false };
    }
    if (computed.kind === "alumni") {
      return { ...row, grade: null, isAlumnus: true };
    }
    return { ...row, grade: computed.value, isAlumnus: false };
  });
}

function validateGrade(grade: number): void {
  if (!Number.isInteger(grade) || grade < 9 || grade > 12) {
    throw new InvalidGradeError();
  }
}

const CLASS_YEAR_MIN_OFFSET = -60;
const CLASS_YEAR_MAX_OFFSET = 10;

/** FR-006 (resolved in /speckit-clarify): currentYear-60 to currentYear+10. */
export function classYearBounds(): { min: number; max: number } {
  const currentYear = new Date().getUTCFullYear();
  return {
    min: currentYear + CLASS_YEAR_MIN_OFFSET,
    max: currentYear + CLASS_YEAR_MAX_OFFSET,
  };
}

/** Mirrors validateGrade()'s pattern. */
export function validateClassYear(classYear: number): void {
  const { min, max } = classYearBounds();
  if (!Number.isInteger(classYear) || classYear < min || classYear > max) {
    throw new InvalidClassYearError(min, max);
  }
}

function validateName(firstName: string, lastName: string): void {
  if (firstName.trim().length === 0 || lastName.trim().length === 0) {
    throw new EmptyNameError();
  }
}

export interface CreateRosterEntryInput {
  teamId: string;
  firstName: string;
  lastName: string;
  /**
   * Graduation year — the only way to set an athlete's class at creation
   * (raw grade is never a direct input here, per schema/athlete.ts's own
   * doc comment: classYear is "the single source of truth for grade/
   * alumni status," with the `grade` column existing only as a fallback
   * for athletes who predate this feature). Grade is always computed from
   * this via lib/athlete/grade.ts's computeGrade(), never stored directly,
   * for a brand-new athlete.
   */
  classYear: number;
  /** Present → link this existing Athlete instead of creating a new one (contracts/roster-admin.md). */
  reuseAthleteId: string | null;
  /** Optional, per-team (requested mid-implementation alongside the jerseyNumber column). */
  jerseyNumber?: number | null;
  ipAddress: string;
}

export interface CreateRosterEntryResult {
  athleteId: string;
  /** Composite, not a surrogate key — roster_entry's real PK is (athleteId, teamId). */
  rosterEntryId: string;
}

/**
 * One-at-a-time roster entry create (T019, FR-007, FR-021). No search/
 * reuse UI exists yet (that's US7's T029) — this already accepts
 * `reuseAthleteId` per the contract, just unreachable from the UI until
 * then.
 */
export async function createRosterEntry(
  input: CreateRosterEntryInput,
): Promise<CreateRosterEntryResult> {
  if (!input.reuseAthleteId) {
    validateName(input.firstName, input.lastName);
    validateClassYear(input.classYear);
  }

  const result = await db.transaction(async (tx) => {
    let athleteId = input.reuseAthleteId;
    if (!athleteId) {
      const [row] = await tx
        .insert(athlete)
        .values({
          firstName: input.firstName.trim(),
          lastName: input.lastName.trim(),
          grade: null,
          classYear: input.classYear,
        })
        .returning({ id: athlete.id });
      athleteId = row!.id;
    }

    await tx.insert(rosterEntry).values({
      athleteId,
      teamId: input.teamId,
      jerseyNumber: input.jerseyNumber ?? null,
    });

    await tx.insert(contributionRecord).values({
      gameId: null,
      contributorName: "admin",
      action: "create",
      resource: `${input.teamId}:${athleteId}`,
      ipAddress: input.ipAddress,
    });

    return { athleteId, rosterEntryId: `${input.teamId}:${athleteId}` };
  });
  safeRevalidatePath(`/team/${input.teamId}`);
  return result;
}

export interface EditRosterEntryInput {
  teamId: string;
  athleteId: string;
  firstName?: string;
  lastName?: string;
  grade?: number;
  /** FR-001: graduation year, settable during edit as well as create. */
  classYear?: number;
  jerseyNumber?: number | null;
  /** Legal audit T1.6: hide (true) or show (false) this athlete on the public site. */
  isHidden?: boolean;
  ipAddress: string;
}

/**
 * Edits a roster line (T019). Name/grade live on the shared `Athlete`
 * row (apply to every team that athlete is on); `jerseyNumber` lives on
 * `RosterEntry` itself (per-team — the same athlete can wear a different
 * number on a different team, requested mid-implementation alongside the
 * schema column).
 *
 * FR-003: once an athlete has a classYear (already on record, or being
 * set by this same edit), a `grade` value in this call has no effect —
 * computed grade (lib/athlete/grade.ts) is the only source of truth from
 * that point on. The UI is expected to hide the raw grade field once
 * classYear is set (contracts/roster-admin.md); this is the service-layer
 * enforcement of that rule, not the primary guard.
 */
export async function editRosterEntry(input: EditRosterEntryInput): Promise<void> {
  if (input.firstName !== undefined || input.lastName !== undefined) {
    validateName(input.firstName ?? "x", input.lastName ?? "x");
  }
  if (input.classYear !== undefined) {
    validateClassYear(input.classYear);
  }

  await db.transaction(async (tx) => {
    const existing = await tx
      .select({
        athleteId: rosterEntry.athleteId,
        classYear: athlete.classYear,
        isHidden: athlete.isHidden,
      })
      .from(rosterEntry)
      .innerJoin(athlete, eq(rosterEntry.athleteId, athlete.id))
      .where(
        and(
          eq(rosterEntry.teamId, input.teamId),
          eq(rosterEntry.athleteId, input.athleteId),
        ),
      )
      .limit(1);
    if (!existing[0]) {
      throw new RecordNotFoundError("Roster entry");
    }
    const effectiveClassYear = input.classYear ?? existing[0].classYear;

    const athleteUpdates: Record<string, unknown> = {};
    if (input.firstName !== undefined) athleteUpdates.firstName = input.firstName.trim();
    if (input.lastName !== undefined) athleteUpdates.lastName = input.lastName.trim();
    if (input.classYear !== undefined) athleteUpdates.classYear = input.classYear;
    // Only counts as a hide/unhide when the value actually changes.
    const visibilityChanged =
      input.isHidden !== undefined && input.isHidden !== existing[0].isHidden;
    if (input.isHidden !== undefined) athleteUpdates.isHidden = input.isHidden;
    if (input.grade !== undefined && effectiveClassYear === null) {
      validateGrade(input.grade);
      athleteUpdates.grade = input.grade;
    }
    if (Object.keys(athleteUpdates).length > 0) {
      await tx.update(athlete).set(athleteUpdates).where(eq(athlete.id, input.athleteId));
    }

    if (input.jerseyNumber !== undefined) {
      await tx
        .update(rosterEntry)
        .set({ jerseyNumber: input.jerseyNumber })
        .where(
          and(
            eq(rosterEntry.teamId, input.teamId),
            eq(rosterEntry.athleteId, input.athleteId),
          ),
        );
    }

    await tx.insert(contributionRecord).values({
      gameId: null,
      contributorName: "admin",
      action: "edit",
      // A hide/unhide gets its own marker so it can be found in the audit trail (T1.6).
      resource: visibilityChanged
        ? `${input.teamId}:${input.athleteId}:${input.isHidden ? "hide" : "unhide"}`
        : `${input.teamId}:${input.athleteId}`,
      ipAddress: input.ipAddress,
    });
  });
  safeRevalidatePath(`/team/${input.teamId}`);
  // A hidden athlete also disappears from (or returns to) these public pages.
  safeRevalidatePath(`/athlete/${input.athleteId}`);
  safeRevalidatePath("/alumni");
}

export interface SearchAthleteMatch {
  athleteId: string;
  firstName: string;
  lastName: string;
  grade: number | null;
}

/**
 * T027 (US7, FR-022, Section 2A): exact, case-insensitive, whitespace-
 * trimmed match on `(firstName + " " + lastName, classYear)`. 2+ matches
 * are treated identically to zero matches (contracts/roster-admin.md) —
 * the caller never receives a disambiguation list.
 *
 * Rekeyed from `grade` to `classYear` (003-v3-roadmap/class-year-alumni-
 * model FR-009): grade drifts every year, so two different real students
 * sharing a name and momentarily the same grade would otherwise false-
 * match. classYear is a stable identity attribute that never drifts.
 */
export async function searchAthlete(
  name: string,
  classYear: number,
): Promise<SearchAthleteMatch | null> {
  const normalizedName = name.trim().toLowerCase().replace(/\s+/g, " ");
  const matches = await db
    .select({
      athleteId: athlete.id,
      firstName: athlete.firstName,
      lastName: athlete.lastName,
      grade: athlete.grade,
    })
    .from(athlete)
    .where(
      and(
        sql`lower(trim(${athlete.firstName}) || ' ' || trim(${athlete.lastName})) = ${normalizedName}`,
        eq(athlete.classYear, classYear),
      ),
    );
  return matches.length === 1 ? matches[0]! : null;
}

export interface BulkImportLine {
  line: string;
  status: "added" | "failed";
  athleteId?: string;
  reason?: string;
}

/**
 * T030 (US7, FR-021 AMENDED, class-year-alumni-model follow-up): one
 * `name,classYear` line per athlete (an optional third field, jersey
 * number, requested mid-implementation alongside the roster_entry.
 * jerseyNumber column — `Name,ClassYear,Number`), no header row. Raw
 * grade is never a bulk-import input — same reasoning as
 * `createRosterEntry`'s own doc comment: classYear is the only source of
 * truth for a brand-new athlete's grade, computed on read. Each line is
 * validated and committed independently — NOT one all-or-nothing
 * transaction (plan.md's ARCH-005/006 Constitution Check) — a malformed
 * line never blocks a valid one elsewhere in the same paste. No search/
 * reuse step: every valid line always creates a new Athlete (FR-021,
 * FR-022's carve-out).
 */
export async function bulkImportRoster(
  teamId: string,
  paste: string,
  ipAddress: string,
): Promise<BulkImportLine[]> {
  const lines = paste
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  const results: BulkImportLine[] = [];
  for (const line of lines) {
    try {
      const parts = line.split(",").map((p) => p.trim());
      if (parts.length < 2 || parts.length > 3) {
        throw new Error('Expected "Name,ClassYear" or "Name,ClassYear,Number"');
      }
      const [namePart, classYearPart, jerseyPart] = parts as [
        string,
        string,
        string?,
      ];
      const spaceIndex = namePart.lastIndexOf(" ");
      if (spaceIndex === -1) {
        throw new Error("Name must include first and last name");
      }
      const firstName = namePart.slice(0, spaceIndex).trim();
      const lastName = namePart.slice(spaceIndex + 1).trim();
      const classYear = Number(classYearPart);
      let jerseyNumber: number | null = null;
      if (jerseyPart !== undefined && jerseyPart.length > 0) {
        jerseyNumber = Number(jerseyPart);
        if (!Number.isInteger(jerseyNumber)) {
          throw new Error("Jersey number must be a whole number");
        }
      }

      validateName(firstName, lastName);
      validateClassYear(classYear);

      const { athleteId } = await createRosterEntry({
        teamId,
        firstName,
        lastName,
        classYear,
        reuseAthleteId: null,
        jerseyNumber,
        ipAddress,
      });
      results.push({ line, status: "added", athleteId });
    } catch (error) {
      const reason =
        error instanceof EmptyNameError || error instanceof InvalidClassYearError
          ? error.userMessage
          : error instanceof Error
            ? error.message
            : "Invalid line";
      results.push({ line, status: "failed", reason });
    }
  }
  return results;
}

export interface RosterDashboardTeam {
  teamId: string;
  label: string;
  count: number;
}

export interface RosterDashboard {
  needsRoster: RosterDashboardTeam[];
  started: RosterDashboardTeam[];
}

/**
 * T036 (US7, FR-023): groups every current Team by zero vs. ≥1
 * RosterEntry. Scoped to `getCurrentTeamIds()` — a sport/gender with Team
 * rows in more than one Season (every one of them, once a school year
 * rolls over) would otherwise list twice, both permanently stuck in
 * "needs roster" for the older, no-longer-relevant season.
 */
export async function getRosterDashboard(): Promise<RosterDashboard> {
  const currentTeamIds = await getCurrentTeamIds();
  if (currentTeamIds.size === 0) {
    return { needsRoster: [], started: [] };
  }
  const rows = await db
    .select({
      teamId: team.id,
      sport: team.sport,
      gender: team.gender,
      count: sql<number>`count(${rosterEntry.athleteId})::int`,
    })
    .from(team)
    .leftJoin(rosterEntry, eq(rosterEntry.teamId, team.id))
    .where(inArray(team.id, [...currentTeamIds]))
    .groupBy(team.id, team.sport, team.gender)
    .orderBy(team.sport, team.gender);

  const needsRoster: RosterDashboardTeam[] = [];
  const started: RosterDashboardTeam[] = [];
  for (const row of rows) {
    const entry = {
      teamId: row.teamId,
      label: formatSportLabel(row.sport as SportName, row.gender),
      count: row.count,
    };
    if (row.count === 0) {
      needsRoster.push(entry);
    } else {
      started.push(entry);
    }
  }
  return { needsRoster, started };
}

export interface RemoveRosterEntryInput {
  teamId: string;
  athleteId: string;
  ipAddress: string;
}

/** Removes a roster entry (T019). Only unlinks the athlete from this team — the Athlete row itself is never deleted (other teams may reference it). */
export async function removeRosterEntry(
  input: RemoveRosterEntryInput,
): Promise<void> {
  await db.transaction(async (tx) => {
    const deleted = await tx
      .delete(rosterEntry)
      .where(
        and(
          eq(rosterEntry.teamId, input.teamId),
          eq(rosterEntry.athleteId, input.athleteId),
        ),
      )
      .returning({ athleteId: rosterEntry.athleteId });
    if (deleted.length === 0) {
      throw new RecordNotFoundError("Roster entry");
    }

    await tx.insert(contributionRecord).values({
      gameId: null,
      contributorName: "admin",
      action: "remove",
      resource: `${input.teamId}:${input.athleteId}`,
      ipAddress: input.ipAddress,
    });
  });
  safeRevalidatePath(`/team/${input.teamId}`);
}
