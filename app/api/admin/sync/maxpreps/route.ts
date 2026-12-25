import { NextRequest, NextResponse } from "next/server";
import {
  ADMIN_SESSION_COOKIE_NAME,
  isValidSessionValue,
} from "@/lib/auth/admin-session";
import { syncAllSchedulesLogged } from "@/lib/scraper/sync";
import { InvalidAdminSecretError, toErrorResponse } from "@/lib/errors";

// Vercel's run-time limit for this function, in seconds. A full scan of every
// team is slow (the scraper pauses between requests), so without this it could
// be cut off at the default limit. Same value the cron route uses.
export const maxDuration = 300;

/**
 * On-demand schedule scan trigger endpoint.
 * Scans all configured sport schedules and populates upcoming events and scores
 * without creating duplicate records.
 */
export async function POST(request: NextRequest): Promise<NextResponse> {
  const sessionValue = request.cookies.get(ADMIN_SESSION_COOKIE_NAME)?.value;
  if (!isValidSessionValue(sessionValue)) {
    const { status, body } = toErrorResponse(new InvalidAdminSecretError());
    return NextResponse.json(body, { status });
  }

  try {
    const { gamesProcessed, teamsProcessed } = await syncAllSchedulesLogged();
    return NextResponse.json({
      resultsUpdated: gamesProcessed,
      teamsProcessed,
      syncedAt: new Date().toISOString(),
    });
  } catch (error) {
    const { status, body } = toErrorResponse(error);
    return NextResponse.json(body, { status });
  }
}
