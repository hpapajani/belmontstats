import type { Metadata } from "next";
import { getFanOverview, getLiveUpdateGateProgress, getMostVisitedTeams, getRecentViews, getTopGamesThisWeek } from "@/lib/db/traffic";
import { TrafficClient } from "./traffic-client";

export const metadata: Metadata = { title: "Traffic · Admin" };
export const dynamic = "force-dynamic";

export default async function AdminTrafficPage() {
  // Run all the database questions at the same time (like asyncio.gather in Python).
  const [overview, topGames, topTeams, recentViews, gateStatus] = await Promise.all([
    getFanOverview(),
    getTopGamesThisWeek(5),
    getMostVisitedTeams(10, 30),
    getRecentViews(25),
    getLiveUpdateGateProgress(),
  ]);
  return <TrafficClient renderedAt={new Date().toISOString()} overview={overview} topGames={topGames} topTeams={topTeams} recentViews={recentViews} gateStatus={gateStatus} />;
}
