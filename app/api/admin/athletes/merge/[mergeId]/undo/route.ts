import { NextRequest, NextResponse } from "next/server";
import { denyUnlessAdmin } from "@/lib/auth/admin-route";
import { undoMerge } from "@/lib/db/athlete-merge";
import { getClientIpFromHeaders } from "@/lib/http/client-ip";
import { isUuid } from "@/lib/http/uuid";
import { toErrorResponse } from "@/lib/errors";

/** POST /api/admin/athletes/merge/[mergeId]/undo : reverses one merge from its saved snapshot. */
export async function POST(request: NextRequest, { params }: { params: Promise<{ mergeId: string }> }): Promise<NextResponse> {
  const denied = denyUnlessAdmin(request);
  if (denied) return denied;
  const { mergeId } = await params;
  if (!isUuid(mergeId)) return NextResponse.json({ error: "BadRequest", message: "Bad merge id" }, { status: 400 });
  try {
    const result = await undoMerge(mergeId, getClientIpFromHeaders(request.headers));
    return NextResponse.json({ ok: true, ...result });
  } catch (error) {
    const { status, body } = toErrorResponse(error);
    return NextResponse.json(body, { status });
  }
}
