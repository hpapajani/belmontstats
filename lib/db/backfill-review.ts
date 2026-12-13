import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { athlete, gamePendingResult, rosterEntry, team } from "@/schema";
import { classYearBounds, createRosterEntry } from "@/lib/db/roster-admin";
import { attachAthleteResult } from "@/lib/scraper/stat-sync";
import { getCurrentTeamIds } from "@/lib/db/current-teams";
import {
  AppError,
  InvalidClassYearError,
  RecordNotFoundError,
} from "@/lib/errors";
import type { Gender, SportName } from "@/config/school.config";

/**
 * Admin review queue for historical-backfill results with no roster
 * match (`schema/pending-result.ts`'s own doc comment has the full
 * founder-decision context, 2026-09-14). One group per (team, athlete
 * name) — an athlete typically appears across several meets/events, and
 * this is resolved once per name, not once per result.
 */
export interface PendingAthleteGroup {
  teamId: string;
  sport: SportName;
  gender: Gender;
  athleteName: string;
  resultCount: number;
  eventNames: string[];
  /** research.md #5 (adapted, see inferredClassYear doc comment below). */
  confidence: "looksFine" | "needsReview";
  /**
   * Only set when confidence === "looksFine". research.md #5 originally
   * called for backward-inferring a *grade* from a matched current-roster
   * athlete's grade + the year gap to the historical season — written
   * before this app's classYear migration existed. classYear is
   * time-invariant (a graduation year doesn't drift), so once a confident
   * current-roster name match is found, that athlete's own classYear
   * *is* the answer directly — no backward-computation needed, and no
   * rollover-date arithmetic to get wrong.
   */
  inferredClassYear: number | null;
  /**
   * Only set when confidence === "looksFine" — the same athlete
   * findConfidentMatch() matched against, to reuse (never duplicate) when
   * resolving. See findConfidentMatch()'s doc comment for the bug this
   * fixes.
   */
  inferredAthleteId: string | null;
  /**
   * An existing athlete profile (any team/sport) whose name exactly matches
   * this pending name, so the review UI can offer a one-click merge into
   * that profile instead of creating a duplicate. Null when there's no
   * match or the name is ambiguous (2+ profiles).
   */
  existingProfile: ExistingProfile | null;
  /**
   * Every profile sharing this exact name. Same-name people with different
   * graduation years are different people, so the review UI merges into the
   * one whose classYear matches the grad year the admin selected.
   */
  existingProfiles: ExistingProfile[];
}

export interface ExistingProfile {
  athleteId: string;
  name: string;
  classYear: number | null;
  /** True when the profile is already on this group's team roster. */
  onTeam: boolean;
}

/** research.md #6: starting thresholds, explicitly left tunable against real backfill data. */
const NAME_MATCH_MAX_DISTANCE = 2;
const MAX_CONSISTENT_EVENT_TYPES = 6;

function normalizeName(name: string): string {
  return name.trim().toLowerCase().replace(/\s+/g, " ");
}

/** Standard DP Levenshtein edit distance. */
function levenshteinDistance(a: string, b: string): number {
  const rows = a.length + 1;
  const cols = b.length + 1;
  const d: number[][] = Array.from({ length: rows }, () =>
    new Array<number>(cols).fill(0),
  );
  for (let i = 0; i < rows; i++) d[i]![0] = i;
  for (let j = 0; j < cols; j++) d[0]![j] = j;
  for (let i = 1; i < rows; i++) {
    for (let j = 1; j < cols; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i]![j] = Math.min(
        d[i - 1]![j]! + 1,
        d[i]![j - 1]! + 1,
        d[i - 1]![j - 1]! + cost,
      );
    }
  }
  return d[rows - 1]![cols - 1]!;
}

/**
 * research.md #5's event-consistency heuristic: a suspiciously wide spread
 * of distinct event names under one name suggests two real people merged
 * under it (e.g. a "sprints" athlete and a "distance" athlete sharing a
 * common name), more than genuine within-season event variety for one
 * athlete. Starting threshold (research.md #6), tunable against real data.
 */
export function hasConsistentEvents(eventNames: string[]): boolean {
  return eventNames.length <= MAX_CONSISTENT_EVENT_TYPES;
}

export interface CurrentRosterAthlete {
  athleteId: string;
  firstName: string;
  lastName: string;
  classYear: number | null;
}

/** One query for every current team's roster, bucketed by (sport, gender) — avoids an N+1 per pending group. */
async function buildCurrentRosterIndex(): Promise<
  Map<string, CurrentRosterAthlete[]>
> {
  const currentTeamIds = await getCurrentTeamIds();
  const index = new Map<string, CurrentRosterAthlete[]>();
  if (currentTeamIds.size === 0) {
    return index;
  }
  const rows = await db
    .select({
      sport: team.sport,
      gender: team.gender,
      athleteId: athlete.id,
      firstName: athlete.firstName,
      lastName: athlete.lastName,
      classYear: athlete.classYear,
    })
    .from(athlete)
    .innerJoin(rosterEntry, eq(rosterEntry.athleteId, athlete.id))
    .innerJoin(team, eq(rosterEntry.teamId, team.id))
    .where(inArray(team.id, [...currentTeamIds]));

  for (const row of rows) {
    const key = `${row.sport}::${row.gender}`;
    const list = index.get(key) ?? [];
    list.push({
      athleteId: row.athleteId,
      firstName: row.firstName,
      lastName: row.lastName,
      classYear: row.classYear,
    });
    index.set(key, list);
  }
  return index;
}

export interface ConfidentMatch {
  athleteId: string;
  classYear: number;
}

/**
 * Confident (exact-or-near-miss, unambiguous) name match against the
 * current roster for this sport/gender. Returns null on zero matches, on
 * 2+ ambiguous matches, or when the single match has no classYear yet
 * (a legacy, not-yet-migrated athlete) — every one of those is a case
 * research.md #5 says shouldn't guess.
 *
 * Returns the matched athlete's own id alongside their classYear — this
 * *is* the same real person the pending result belongs to (by
 * construction: an unambiguous current-roster name match), so resolving
 * "looksFine" must reuse this athleteId, never create a second Athlete
 * row for them. Bug found live 2026-09-22: `resolvePendingAthlete()`
 * always created fresh, producing one duplicate Athlete per sport for
 * anyone who plays more than one.
 */
export function findConfidentMatch(
  athleteName: string,
  rosterIndex: Map<string, CurrentRosterAthlete[]>,
  sport: SportName,
  gender: Gender,
): ConfidentMatch | null {
  const roster = rosterIndex.get(`${sport}::${gender}`) ?? [];
  const target = normalizeName(athleteName);
  const candidates = roster.filter(
    (r) =>
      levenshteinDistance(
        target,
        normalizeName(`${r.firstName} ${r.lastName}`),
      ) <= NAME_MATCH_MAX_DISTANCE && r.classYear !== null,
  );
  return candidates.length === 1
    ? {
        athleteId: candidates[0]!.athleteId,
        classYear: candidates[0]!.classYear!,
      }
    : null;
}

export async function listPendingAthletes(): Promise<PendingAthleteGroup[]> {
  const rows = await db
    .select({
      teamId: gamePendingResult.teamId,
      athleteName: gamePendingResult.athleteName,
      eventName: gamePendingResult.eventName,
      sport: team.sport,
      gender: team.gender,
    })
    .from(gamePendingResult)
    .innerJoin(team, eq(gamePendingResult.teamId, team.id));

  interface RawGroup {
    teamId: string;
    sport: SportName;
    gender: Gender;
    athleteName: string;
    resultCount: number;
    eventNames: string[];
  }
  const groups = new Map<string, RawGroup>();
  for (const row of rows) {
    const key = `${row.teamId}::${row.athleteName}`;
    let group = groups.get(key);
    if (!group) {
      group = {
        teamId: row.teamId,
        sport: row.sport as SportName,
        gender: row.gender,
        athleteName: row.athleteName,
        resultCount: 0,
        eventNames: [],
      };
      groups.set(key, group);
    }
    group.resultCount++;
    if (!group.eventNames.includes(row.eventName)) {
      group.eventNames.push(row.eventName);
    }
  }

  const teamIds = new Set([...groups.values()].map((g) => g.teamId));
  // independent lookups run together: each round trip to the database costs ~80ms
  const [rosterIndex, allAthletes, entries] = await Promise.all([
    buildCurrentRosterIndex(),
    groups.size > 0
      ? db
          .select({
            id: athlete.id,
            firstName: athlete.firstName,
            lastName: athlete.lastName,
            classYear: athlete.classYear,
          })
          .from(athlete)
      : Promise.resolve([]),
    groups.size > 0
      ? db
          .select({ athleteId: rosterEntry.athleteId, teamId: rosterEntry.teamId })
          .from(rosterEntry)
          .where(inArray(rosterEntry.teamId, [...teamIds]))
      : Promise.resolve([]),
  ]);

  const profilesByName = new Map<string, ExistingProfile[]>();
  const onTeamKeys = new Set<string>();
  for (const a of allAthletes) {
    const key = normalizeName(`${a.firstName} ${a.lastName}`);
    const list = profilesByName.get(key) ?? [];
    list.push({
      athleteId: a.id,
      name: `${a.firstName} ${a.lastName}`.trim(),
      classYear: a.classYear,
      onTeam: false,
    });
    profilesByName.set(key, list);
  }
  for (const e of entries) onTeamKeys.add(`${e.teamId}::${e.athleteId}`);

  const result: PendingAthleteGroup[] = [];
  for (const group of groups.values()) {
    const eventsConsistent = hasConsistentEvents(group.eventNames);
    const match = eventsConsistent
      ? findConfidentMatch(
          group.athleteName,
          rosterIndex,
          group.sport,
          group.gender,
        )
      : null;

    const candidates = profilesByName.get(normalizeName(group.athleteName));
    const existingProfiles = (candidates ?? []).map((c) => ({
      ...c,
      onTeam: onTeamKeys.has(`${group.teamId}::${c.athleteId}`),
    }));
    const existingProfile =
      existingProfiles.length === 1 ? existingProfiles[0]! : null;

    result.push({
      ...group,
      confidence: match !== null ? "looksFine" : "needsReview",
      inferredClassYear: match?.classYear ?? null,
      inferredAthleteId: match?.athleteId ?? null,
      existingProfile,
      existingProfiles,
    });
  }
  // Athletes with an existing profile first (quick merge wins), then by name.
  return result.sort(
    (a, b) =>
      Number(b.existingProfiles.length > 0) -
        Number(a.existingProfiles.length > 0) ||
      a.athleteName.localeCompare(b.athleteName),
  );
}

export interface ResolvePendingInput {
  teamId: string;
  athleteName: string;
  action: "create" | "ignore";
  /**
   * Required for "create" — graduation year is the only input; grade is
   * always computed from it (contracts/roster-admin.md, same as the
   * manual admin roster screen's `createRosterEntry`).
   */
  classYear?: number;
  /**
   * Links to an already-existing Athlete instead of creating a new one
   * (same reuse mechanism `createRosterEntry` already exposes to the
   * manual roster-add form). When set, `classYear` is still required but
   * only used for validation context — the existing athlete's own
   * classYear is untouched (matches `createRosterEntry`'s existing
   * reuse-path semantics).
   */
  reuseAthleteId?: string | null;
  ipAddress: string;
}

/**
 * "ignore" deletes the pending rows with no other effect. "create" turns
 * the name into a real Athlete + RosterEntry (reusing the same
 * `createRosterEntry` path the manual admin roster screen uses, so it
 * gets the same ContributionRecord audit trail) and attaches every
 * pending result for that (team, name) pair via `attachAthleteResult`
 * (the same per-sport stat-table write the ongoing sync uses) before
 * deleting the now-resolved pending rows.
 */
export async function resolvePendingAthlete(
  input: ResolvePendingInput,
): Promise<{ athleteId: string | null }> {
  const pending = await db
    .select()
    .from(gamePendingResult)
    .where(
      and(
        eq(gamePendingResult.teamId, input.teamId),
        eq(gamePendingResult.athleteName, input.athleteName),
      ),
    );
  if (pending.length === 0) {
    throw new RecordNotFoundError("Pending result");
  }

  if (input.action === "ignore") {
    await db
      .delete(gamePendingResult)
      .where(
        and(
          eq(gamePendingResult.teamId, input.teamId),
          eq(gamePendingResult.athleteName, input.athleteName),
        ),
      );
    return { athleteId: null };
  }

  // A present-but-out-of-range classYear is caught by createRosterEntry's
  // own validateClassYear call below; this just fails fast on "missing
  // entirely" before the team lookup, with the same real bounds in the
  // message.
  const classYear = input.classYear;
  if (classYear === undefined) {
    const { min, max } = classYearBounds();
    throw new InvalidClassYearError(min, max);
  }

  const [teamRow] = await db
    .select({ sport: team.sport })
    .from(team)
    .where(eq(team.id, input.teamId))
    .limit(1);
  if (!teamRow) {
    throw new RecordNotFoundError("Team");
  }
  const sport = teamRow.sport as SportName;

  const [firstName, ...rest] = input.athleteName.trim().split(/\s+/);
  const lastName = rest.join(" ");

  // Merging into a profile already on this team's roster: skip the roster
  // insert (its PK is (athleteId, teamId)) and just attach the results.
  let alreadyOnTeam = false;
  if (input.reuseAthleteId) {
    const [existingEntry] = await db
      .select({ athleteId: rosterEntry.athleteId })
      .from(rosterEntry)
      .where(
        and(
          eq(rosterEntry.athleteId, input.reuseAthleteId),
          eq(rosterEntry.teamId, input.teamId),
        ),
      )
      .limit(1);
    alreadyOnTeam = !!existingEntry;
  }

  const athleteId = alreadyOnTeam
    ? input.reuseAthleteId!
    : (
        await createRosterEntry({
          teamId: input.teamId,
          firstName: firstName ?? "",
          lastName,
          classYear,
          reuseAthleteId: input.reuseAthleteId ?? null,
          ipAddress: input.ipAddress,
        })
      ).athleteId;

  for (const row of pending) {
    await attachAthleteResult({
      sport,
      gameId: row.gameId,
      athleteId,
      athleteResult: {
        athleteName: input.athleteName,
        eventName: row.eventName,
        resultValue: row.resultValue,
        resultType: (row.resultType as "time" | "distance" | null) ?? undefined,
        place: row.place ?? undefined,
      },
      allowOverwrite: true, // freshly resolved — no human edit exists yet to protect
    });
  }

  await db
    .delete(gamePendingResult)
    .where(
      and(
        eq(gamePendingResult.teamId, input.teamId),
        eq(gamePendingResult.athleteName, input.athleteName),
      ),
    );

  return { athleteId };
}

export interface AddAllResult {
  athleteName: string;
  status: "added" | "failed";
  athleteId?: string;
  reason?: string;
}

/**
 * research.md #2: no new bulk-specific audit action — each athlete goes
 * through the same `resolvePendingAthlete()` → `createRosterEntry()` path
 * one-at-a-time approval already uses, which already writes its own
 * `contributionRecord`. Per-group try/catch isolation (ARCH-005/006,
 * matches `bulkImportRoster()`'s existing per-line precedent) — a
 * failure on one athlete never stops the rest, and there's no batch cap
 * (resolved in /speckit-clarify): the whole "Looks Fine" group commits in
 * one call regardless of size.
 */
export async function addAllLooksFine(
  teamId: string,
  ipAddress: string,
): Promise<AddAllResult[]> {
  const allGroups = await listPendingAthletes();
  const looksFine = allGroups.filter(
    (g) => g.teamId === teamId && g.confidence === "looksFine",
  );

  const results: AddAllResult[] = [];
  for (const group of looksFine) {
    try {
      const { athleteId } = await resolvePendingAthlete({
        teamId: group.teamId,
        athleteName: group.athleteName,
        action: "create",
        classYear: group.inferredClassYear!,
        reuseAthleteId: group.inferredAthleteId,
        ipAddress,
      });
      results.push({
        athleteName: group.athleteName,
        status: "added",
        athleteId: athleteId ?? undefined,
      });
    } catch (error) {
      // AppError's own doc comment (lib/errors/index.ts): never surface the
      // raw internal `message` to a user, even an admin — only `userMessage`
      // is contract-safe. Unknown errors get a generic fallback, same as
      // `toErrorResponse()`'s reasoning for a route boundary.
      results.push({
        athleteName: group.athleteName,
        status: "failed",
        reason:
          error instanceof AppError
            ? error.userMessage
            : "Something went wrong",
      });
    }
  }
  return results;
}
