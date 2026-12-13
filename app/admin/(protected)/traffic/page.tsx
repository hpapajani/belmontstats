import {
  getTrafficSummary,
  getMostVisitedTeams,
  getRecentViews,
  getLiveUpdateGateProgress,
} from "@/lib/db/traffic";
import { TrafficClient } from "./traffic-client";

export const dynamic = "force-dynamic";

export default async function AdminTrafficPage() {
  const [summary, visitedTeams, recentViews, gateStatus] = await Promise.all([
    getTrafficSummary(),
    getMostVisitedTeams(10),
    getRecentViews(25),
    getLiveUpdateGateProgress(),
  ]);

  return (
    <TrafficClient
      summary={summary}
      visitedTeams={visitedTeams}
      recentViews={recentViews}
      gateStatus={gateStatus}
    />
  );
}
