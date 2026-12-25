import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AdminPage } from "@/components/admin/page-template";
import { getTeamHeroEditorData } from "@/lib/db/team-hero";
import { formatSportLabel } from "@/lib/game/labels";
import { isUuid } from "@/lib/http/uuid";
import { describeInheritedHero } from "@/lib/ui/team-hero";
import type { SportName } from "@/config/school.config";
import { HeroEditor } from "./hero-editor";

export const metadata: Metadata = { title: "Team hero · Admin" };
export const dynamic = "force-dynamic";

/**
 * /admin/teams/[teamId]/hero: set the big banner photo for ONE season of a team. A season without its own
 * photo borrows the nearest other season's (the status line below says which). Reached by the pencil on the team page.
 */
export default async function TeamHeroPage({ params }: { params: Promise<{ teamId: string }> }) {
  const { teamId } = await params;
  if (!isUuid(teamId)) notFound();
  const data = await getTeamHeroEditorData(teamId);
  if (!data) notFound();

  const teamName = formatSportLabel(data.sport as SportName, data.gender);
  // The "Not set. Showing the 2025 background" wording lives in lib/ui/team-hero.ts. null means "has its own".
  const status = describeInheritedHero(data.resolved) ?? "Set for this season";

  return (
    <AdminPage title={`${teamName}, ${data.seasonLabel} hero`}>
      <p className="t-label -mt-3 mb-2 flex flex-wrap items-center gap-x-1">
        <Link className="inline-flex min-h-11 items-center text-link hover:underline" href="/admin/rosters">Rosters</Link> / {teamName} / {data.seasonLabel}
        {" · "}
        <Link className="inline-flex min-h-11 items-center text-link hover:underline" href={`/team/${data.teamId}`}>View team page</Link>
      </p>
      <HeroEditor
        teamId={data.teamId}
        teamName={teamName}
        seasonLabel={data.seasonLabel}
        status={status}
        hasOwn={data.hasOwn}
        otherSeasonsWithHero={data.otherSeasonsWithHero}
        otherSeasons={data.programTeamIds.length - 1}
        desktopUrl={data.resolved.desktop}
        mobileUrl={data.resolved.mobile}
      />
    </AdminPage>
  );
}
