import { describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { buildSessionCookieValue } from "@/lib/auth/admin-session";

vi.mock("@/lib/scraper/sync", () => ({
  syncAllSchedulesLogged: vi.fn(),
}));
vi.mock("@/lib/scraper/maxpreps-backfill", () => ({
  runIncrementalBackfill: vi.fn(),
}));
vi.mock("@/lib/scraper/run-sync", () => ({
  runSync: vi.fn(),
}));

import { syncAllSchedulesLogged as syncAllSchedules } from "@/lib/scraper/sync";
import { runSync } from "@/lib/scraper/run-sync";
import { POST as postSync } from "@/app/api/admin/sync/[source]/route";

/** Contract for POST /api/admin/sync/[source] — mocks the actual scraper calls (real-markup/network behavior is covered elsewhere: tests/unit/maxpreps-parser.test.ts, tests/unit/athleticnet-parser.test.ts, tests/integration/sync-lock.test.ts). */
function postAdminSync(
  source: string,
  cookieValue?: string,
): Promise<Response> {
  const headers: HeadersInit = {};
  if (cookieValue !== undefined) {
    headers["cookie"] = `admin_session=${cookieValue}`;
  }
  const request = new NextRequest(`http://localhost/api/admin/sync/${source}`, {
    method: "POST",
    headers,
  });
  return postSync(request, { params: Promise.resolve({ source }) });
}

describe("POST /api/admin/sync/[source]", () => {
  it("rejects a request with no session cookie", async () => {
    const response = await postAdminSync("maxpreps");
    expect(response.status).toBe(401);
  });

  it("rejects an unrecognized source with 400", async () => {
    const response = await postAdminSync(
      "not-a-real-source",
      buildSessionCookieValue(),
    );
    expect(response.status).toBe(400);
  });

  it("triggers the MaxPreps schedule sync and returns its game count as resultsUpdated", async () => {
    vi.mocked(syncAllSchedules).mockResolvedValue({
      teamsProcessed: 5,
      gamesProcessed: 12,
    });
    const response = await postAdminSync("maxpreps", buildSessionCookieValue());
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.resultsUpdated).toBe(12);
    expect(syncAllSchedules).toHaveBeenCalled();
  });

  it("still routes athleticnet through the existing lock-guarded runSync", async () => {
    vi.mocked(runSync).mockResolvedValue({
      resultsUpdated: 3,
      syncedAt: "2026-09-11T00:00:00.000Z",
    });
    const response = await postAdminSync(
      "athleticnet",
      buildSessionCookieValue(),
    );
    expect(response.status).toBe(200);
    expect(runSync).toHaveBeenCalledWith("athleticnet");
  });
});
