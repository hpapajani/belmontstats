import { formatSportLabel as formatGameSport, formatOpponentName as formatGameOpponent } from "@/lib/game/labels";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Image from "next/image";
import { getBoxScoreMeta, getBoxScoreStats } from "@/lib/db/box-score-read";
import type { StatShape } from "@/config/school.config";
import { schoolConfig } from "@/config/school.config";
import { formatOpponentName, formatSportLabel } from "@/lib/game/labels";
import { EditGameButton } from "@/components/edit-game-button";
import { SportIconBadge } from "@/components/sport-icon-badge";
import { BoxScoreTable } from "./box-score-table";
import { CoverageNote } from "@/components/coverage-note";
import { formatDisplayDate } from "@/lib/game/format-date";

export const revalidate = 300;

export async function generateMetadata({
  params,
}: {
  params: Promise<{ gameId: string }>;
}): Promise<Metadata> {
  const { gameId } = await params;
  const meta = await getBoxScoreMeta(gameId).catch(() => null);
  return {
    title: meta ? `${formatGameSport(meta.sport, meta.gender)} vs. ${formatGameOpponent(meta.opponent)}` : "Box score",
  };
}

export default async function BoxScorePage({
  params,
}: {
  params: Promise<{ gameId: string }>;
}) {
  const { gameId } = await params;
  const meta = await getBoxScoreMeta(gameId);
  if (!meta) {
    notFound();
  }

  const hasScore = meta.teamScore !== null && meta.opponentScore !== null;
  const opponent = formatOpponentName(meta.opponent);

  return (
    <main className="grid gap-3.5">
      <section className="overflow-hidden rounded-panel bg-panel">
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div className="flex min-w-0 items-center gap-3">
            <SportIconBadge
              sport={meta.sport}
              gender={meta.gender}
              className="shrink-0"
            />
            <div className="min-w-0">
              <h1 className="text-xl leading-tight font-bold sm:text-2xl">
                {formatSportLabel(meta.sport, meta.gender)} vs. {opponent}
              </h1>
              <p className="mt-0.5 text-sm text-muted">
                {formatDisplayDate(meta.date)} ({meta.homeAway})
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <EditGameButton
              gameId={gameId}
              status={meta.status}
              sport={meta.sport}
            />
          </div>
        </div>

        {hasScore && (
          <div className="grid grid-cols-2" aria-label="Final score">
            <div className="relative flex min-h-28 flex-col items-end justify-center gap-0.5 overflow-hidden bg-team px-4 py-3.5 text-right text-white sm:pl-24">
              <Image
                src="/images/belmont-stats-logo.png"
                alt=""
                width={110}
                height={110}
                className="pointer-events-none absolute top-1/2 -left-6 hidden -translate-y-1/2 opacity-95 sm:block"
              />
              <span className="font-bold">{schoolConfig.name}</span>
              <span className="text-[clamp(2.5rem,9vw,3.5rem)] leading-none font-extrabold tracking-tight tabular-nums">
                {meta.teamScore}
              </span>
            </div>
            <div className="flex min-h-28 flex-col justify-center gap-0.5 bg-opp px-4 py-3.5">
              <span className="font-bold">{opponent}</span>
              <span className="text-[clamp(2.5rem,9vw,3.5rem)] leading-none font-extrabold tracking-tight tabular-nums">
                {meta.opponentScore}
              </span>
            </div>
          </div>
        )}

        {meta.status === "scheduled" && (
          <p className="px-4 py-3 text-muted">
            This game hasn&apos;t been played yet.
          </p>
        )}
        {meta.status === "awaiting_stats" && (
          <p className="px-4 py-3 text-muted">
            The stats crew hasn&apos;t submitted this game&apos;s box score yet.
            Check back soon.
          </p>
        )}
        {meta.status === "final_score_only" && (
          <p className="px-4 py-3 text-muted">
            Only the final score was recorded for this game. No individual
            athlete stats are available.
          </p>
        )}
        {meta.status === "no_data_available" && (
          <p className="px-4 py-3 text-muted">
            No results are available for this game yet.
          </p>
        )}
      </section>

      {(meta.status === "stats_submitted" ||
        meta.status === "corrected" ||
        meta.status === "stats_synced") && (
        <section className="rounded-panel bg-panel px-4 pt-3.5 pb-3">
          <h2 className="mb-1 text-[1.0625rem] font-bold">Player stats</h2>
          <BoxScoreStatsSection shape={meta.shape} gameId={gameId} />
        </section>
      )}
      {/* Legal audit T1.18 (F27): stats here cover only recorded games. */}
      <CoverageNote className="px-1" />
    </main>
  );
}

async function BoxScoreStatsSection({
  shape,
  gameId,
}: {
  shape: StatShape;
  gameId: string;
}) {
  const stats = await getBoxScoreStats(shape, gameId);
  return <BoxScoreTable stats={stats} />;
}
