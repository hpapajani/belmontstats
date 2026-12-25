import { NextRequest, NextResponse } from "next/server";
import { denyUnlessAdmin } from "@/lib/auth/admin-route";
import { getTeamRosterForAdmin } from "@/lib/db/roster-admin";
import { toErrorResponse } from "@/lib/errors";

/**
 * GET: one team's roster, for the two-pane Rosters page. Switching teams fetches this
 * instead of reloading the whole page.
 */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ teamId: string }> },
): Promise<NextResponse> {
  const denied = denyUnlessAdmin(request);
  if (denied) return denied;
  const { teamId } = await params;
  try {
    const roster = await getTeamRosterForAdmin(teamId);
    return NextResponse.json({ roster }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    const { status, body } = toErrorResponse(error);
    return NextResponse.json(body, { status });
  }
}
