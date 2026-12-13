import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { buildSessionCookieValue } from "@/lib/auth/admin-session";
import { GET as sessionStatus } from "@/app/api/admin/session-status/route";

function checkStatus(cookieValue?: string): Promise<Response> {
  const headers: HeadersInit = {};
  if (cookieValue !== undefined) {
    headers["cookie"] = `admin_session=${cookieValue}`;
  }
  const request = new NextRequest("http://localhost/api/admin/session-status", {
    headers,
  });
  return sessionStatus(request);
}

/** T032 — contracts/admin-nav-logout.md `GET /api/admin/session-status`. */
describe("GET /api/admin/session-status", () => {
  it("returns isAdmin: false with no session cookie", async () => {
    const response = await checkStatus();
    const body = await response.json();
    expect(response.status).toBe(200);
    expect(body.isAdmin).toBe(false);
  });

  it("returns isAdmin: true with a valid session cookie", async () => {
    const response = await checkStatus(buildSessionCookieValue());
    const body = await response.json();
    expect(response.status).toBe(200);
    expect(body.isAdmin).toBe(true);
  });
});
