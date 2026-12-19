import { NextRequest, NextResponse } from "next/server";
import { denyUnlessAdmin } from "@/lib/auth/admin-route";
import { mergeAthletes, type MergeResolution } from "@/lib/db/athlete-merge";
import { getClientIpFromHeaders } from "@/lib/http/client-ip";
import { isUuid } from "@/lib/http/uuid";
import { toErrorResponse } from "@/lib/errors";

const CHOICES = ["survivor", "loser", "sum", "manual"];

/** True when `r` has the shape of a MergeResolution (the database layer then checks the values themselves). */
function isResolution(r: unknown): r is MergeResolution {
  if (typeof r !== "object" || r === null) return false;
  const x = r as Record<string, unknown>;
  return (
    typeof x.table === "string" &&
    typeof x.key === "string" &&
    typeof x.choice === "string" &&
    CHOICES.includes(x.choice) &&
    (x.values === undefined || (typeof x.values === "object" && x.values !== null))
  );
}

/** POST /api/admin/athletes/merge  body: { survivorId, loserId, resolutions: [...] } */
export async function POST(request: NextRequest): Promise<NextResponse> {
  const denied = denyUnlessAdmin(request);
  if (denied) return denied;

  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (
    !body ||
    !isUuid(body.survivorId) ||
    !isUuid(body.loserId) ||
    !Array.isArray(body.resolutions) ||
    !body.resolutions.every(isResolution)
  ) {
    return NextResponse.json({ error: "BadRequest", message: "Malformed request body" }, { status: 400 });
  }
  try {
    const result = await mergeAthletes({
      survivorId: body.survivorId,
      loserId: body.loserId,
      resolutions: body.resolutions as MergeResolution[],
      ipAddress: getClientIpFromHeaders(request.headers),
    });
    return NextResponse.json({ ok: true, ...result });
  } catch (error) {
    const { status, body: errBody } = toErrorResponse(error);
    return NextResponse.json(errBody, { status });
  }
}
