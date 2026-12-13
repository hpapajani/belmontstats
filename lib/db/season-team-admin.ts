import { and, eq } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { season, team } from "@/schema";
import { safeRevalidatePath } from "@/lib/cache/revalidate";
import { schoolConfig, type Gender, type SportName } from "@/config/school.config";
import { DuplicateTeamError, InvalidSportError } from "@/lib/errors";
import {
  deriveSeasonDates,
  deriveSeasonLabel,
  type SeasonType,
} from "@/lib/season/season-dates";

export interface CreateSeasonTeamInput {
  sport: string;
  gender: string;
  seasonType: SeasonType;
  /** Fall/spring: that season's own calendar year. Winter: its starting year (label shows both). */
  year: number;
}

export interface CreateSeasonTeamResult {
  teamId: string;
  seasonId: string;
}

function isConfiguredSportGender(sport: string, gender: string): boolean {
  return schoolConfig.sports.some(
    (offering) =>
      offering.sport === sport && (offering.genders as string[]).includes(gender),
  );
}

/**
 * T033 (US7, FR-019, FR-020 AMENDED): validates sport/gender against
 * `schoolConfig` (Rugby/Track/Outdoor Track require the code deploy
 * first — this endpoint does not substitute for that, FR-019), creates/
 * reuses a Season by `(label, seasonType)`, creates the Team, and
 * revalidates the affected public pages on-demand (FR-020 — visible
 * immediately, not after the next scheduled ISR window).
 */
export async function createSeasonTeam(
  input: CreateSeasonTeamInput,
): Promise<CreateSeasonTeamResult> {
  if (!isConfiguredSportGender(input.sport, input.gender)) {
    throw new InvalidSportError();
  }
  const sport = input.sport as SportName;
  const gender = input.gender as Gender;
  const seasonLabel = deriveSeasonLabel(input.seasonType, input.year);
  const { startDate, endDate } = deriveSeasonDates(input.seasonType, input.year);

  const result = await db.transaction(async (tx) => {
    let seasonRow = (
      await tx
        .select({ id: season.id })
        .from(season)
        .where(
          and(
            eq(season.label, seasonLabel),
            eq(season.seasonType, input.seasonType),
          ),
        )
        .limit(1)
    )[0];

    if (!seasonRow) {
      const [inserted] = await tx
        .insert(season)
        .values({
          label: seasonLabel,
          seasonType: input.seasonType,
          startDate,
          endDate,
        })
        .returning({ id: season.id });
      seasonRow = inserted!;
    }

    const existingTeam = (
      await tx
        .select({ id: team.id })
        .from(team)
        .where(
          and(
            eq(team.sport, sport),
            eq(team.gender, gender),
            eq(team.seasonId, seasonRow.id),
          ),
        )
        .limit(1)
    )[0];
    if (existingTeam) {
      throw new DuplicateTeamError();
    }

    const [teamRow] = await tx
      .insert(team)
      .values({ sport, gender, seasonId: seasonRow.id })
      .returning({ id: team.id });

    return { teamId: teamRow!.id, seasonId: seasonRow.id };
  });

  safeRevalidatePath(`/team/${result.teamId}`);
  safeRevalidatePath("/teams");
  return result;
}
