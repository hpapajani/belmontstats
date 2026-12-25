import { and, eq, isNotNull } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { athlete, rosterEntry, season, team } from "@/schema";
import { computeGrade } from "@/lib/athlete/grade";
import type { Gender, SportName } from "@/config/school.config";

export interface AlumnusHistory {
  athleteId: string;
  firstName: string;
  lastName: string;
  classYear: number;
  teams: { sport: SportName; gender: Gender; seasonLabel: string }[];
}

export interface AlumniHistoryRow {
  athleteId: string;
  firstName: string;
  lastName: string;
  classYear: number | null;
  sport: string;
  gender: Gender;
  seasonLabel: string;
}

/**
 * Pure grouping/filtering step, split out from the DB fetch so it's
 * directly unit-testable per TEST-010 (DB-free). Filters to athletes for
 * whom computeGrade(classYear, asOfDate) is alumni, then groups their
 * full roster history by sport.
 */
export function groupAlumniBySport(
  rows: AlumniHistoryRow[],
  asOfDate: Date,
): Map<SportName, AlumnusHistory[]> {
  const alumni = new Map<string, AlumnusHistory>();
  const result = new Map<SportName, AlumnusHistory[]>();

  for (const row of rows) {
    if (row.classYear === null) {
      continue;
    }
    if (computeGrade(row.classYear, asOfDate)?.kind !== "alumni") {
      continue;
    }

    let entry = alumni.get(row.athleteId);
    if (!entry) {
      entry = {
        athleteId: row.athleteId,
        firstName: row.firstName,
        lastName: row.lastName,
        classYear: row.classYear,
        teams: [],
      };
      alumni.set(row.athleteId, entry);
    }
    entry.teams.push({
      sport: row.sport as SportName,
      gender: row.gender,
      seasonLabel: row.seasonLabel,
    });

    const sportKey = row.sport as SportName;
    const list = result.get(sportKey) ?? [];
    if (!list.some((a) => a.athleteId === row.athleteId)) {
      list.push(entry);
      result.set(sportKey, list);
    }
  }

  return result;
}

/**
 * contracts/alumni-query.md: every athlete for whom computeGrade(classYear,
 * today) is alumni, with their full roster_entry -> team -> season
 * history, grouped by sport. Athletes with no classYear are excluded —
 * FR-010 only promises this for athletes the migration/roster process has
 * actually assigned a graduation year to. Data layer only — no route, no
 * page here (design-overhaul's Alumni page is the consumer).
 */
export async function getAlumniBySport(): Promise<
  Map<SportName, AlumnusHistory[]>
> {
  const rows = await db
    .select({
      athleteId: athlete.id,
      firstName: athlete.firstName,
      lastName: athlete.lastName,
      classYear: athlete.classYear,
      sport: team.sport,
      gender: team.gender,
      seasonLabel: season.label,
    })
    .from(athlete)
    .innerJoin(rosterEntry, eq(rosterEntry.athleteId, athlete.id))
    .innerJoin(team, eq(rosterEntry.teamId, team.id))
    .innerJoin(season, eq(team.seasonId, season.id))
    .where(and(isNotNull(athlete.classYear), eq(athlete.isHidden, false)));

  return groupAlumniBySport(rows, new Date());
}
