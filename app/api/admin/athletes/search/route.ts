import { NextRequest, NextResponse } from "next/server";
import { denyUnlessAdmin } from "@/lib/auth/admin-route";
import { searchAthletesByName } from "@/lib/db/athlete-admin";
import { isUuid } from "@/lib/http/uuid";
import { toErrorResponse } from "@/lib/errors";

/** GET /api/admin/athletes/search?q=maya&exclude=<athleteId> : name search for the "Merge with another athlete" box. */
export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = denyUnlessAdmin(request);
  if (denied) return denied;
  const q = request.nextUrl.searchParams.get("q") ?? "";
  const exclude = request.nextUrl.searchParams.get("exclude") ?? "";
  if (!isUuid(exclude)) return NextResponse.json({ error: "BadRequest", message: "Bad request" }, { status: 400 });
  try {
    return NextResponse.json({ results: await searchAthletesByName(q, exclude) });
  } catch (error) {
    const { status, body } = toErrorResponse(error);
    return NextResponse.json(body, { status });
  }
}
