import { NextRequest, NextResponse } from "next/server";
import { denyUnlessAdmin } from "@/lib/auth/admin-route";
import { applyHeroToAllSeasons } from "@/lib/db/team-hero";
import { isUuid } from "@/lib/http/uuid";
import { toErrorResponse } from "@/lib/errors";

/** POST /api/admin/teams/[teamId]/hero/apply-all : "Use this for all seasons". */
export async function POST(request: NextRequest, { params }: { params: Promise<{ teamId: string }> }): Promise<NextResponse> {
  const denied = denyUnlessAdmin(request);
  if (denied) return denied;
  const { teamId } = await params;
  if (!isUuid(teamId)) return NextResponse.json({ error: "BadRequest", message: "Bad team id" }, { status: 400 });
  try {
    return NextResponse.json({ ok: true, ...(await applyHeroToAllSeasons(teamId)) });
  } catch (error) {
    const { status, body } = toErrorResponse(error);
    return NextResponse.json(body, { status });
  }
}
