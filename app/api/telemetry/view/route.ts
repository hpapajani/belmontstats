import { NextRequest, NextResponse } from "next/server";
import { createHmac } from "node:crypto";
import { recordPageView } from "@/lib/db/traffic";
import { assertNotRateLimited, telemetryRule } from "@/lib/auth/rate-limit";
import { RateLimitedError } from "@/lib/errors";
import { getClientIpFromHeaders } from "@/lib/http/client-ip";
import type { ViewType } from "@/schema";

/** Longest page path we will store. Real paths are far shorter (a UUID path is ~50 chars). */
const MAX_PATH_LENGTH = 200;
const MAX_BODY_CHARS = 2000;
const UUID_RE = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;

/**
 * Turns whatever the client sent into a safe path like "/team/123", or null if it
 * is not usable. The referer header is a full URL ("https://site/team/1"), so we
 * keep only its path part. Anything not starting with "/" or too long is dropped.
 */
function cleanPath(raw: unknown): string | null {
  if (typeof raw !== "string" || raw.length === 0) return null;
  let path = raw;
  if (/^https?:\/\//i.test(path)) {
    try {
      path = new URL(path).pathname;
    } catch {
      return null;
    }
  }
  if (!path.startsWith("/") || path.length > MAX_PATH_LENGTH) return null;
  return path;
}

/** Only accept a real UUID; anything else becomes null (and is simply not stored). */
function cleanId(raw: unknown): string | null {
  return typeof raw === "string" && UUID_RE.test(raw) ? raw : null;
}

/**
 * Builds a short anonymous visitor id from the browser + IP address.
 *
 * It is a keyed hash (HMAC) using a SECRET key that changes every day. Because
 * the secret is never in the code, nobody can rebuild the hash for a guessed IP
 * address, which a plain hash with a public salt would allow. Returns null when
 * TELEMETRY_SALT_SECRET is not set, in which case we do not record the view.
 */
function hashUserAgentAndIp(userAgent: string, ip: string): string | null {
  const secret = process.env.TELEMETRY_SALT_SECRET;
  if (!secret) return null;
  const today = new Date().toISOString().slice(0, 10);
  const dailyKey = createHmac("sha256", secret).update(today).digest();
  return createHmac("sha256", dailyKey)
    .update(`${userAgent}::${ip}`)
    .digest("hex")
    .slice(0, 24);
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  try {
    let body: {
      path?: string;
      viewType?: ViewType;
      teamId?: string;
      gameId?: string;
    } = {};

    // Limit how often one visitor can write rows (stops database-filling floods).
    const ip = getClientIpFromHeaders(request.headers);
    await assertNotRateLimited("telemetry", ip, telemetryRule);

    const contentType = request.headers.get("content-type") || "";
    if (contentType.includes("application/json") || contentType.includes("text/plain")) {
      try {
        const text = await request.text();
        if (text.length > MAX_BODY_CHARS) {
          return NextResponse.json({ success: false }, { status: 413 });
        }
        if (text) {
          body = JSON.parse(text);
        }
      } catch {
        // Fallback to empty if parse fails
      }
    }

    const searchParams = request.nextUrl.searchParams;
    const path =
      cleanPath(body.path) ??
      cleanPath(searchParams.get("path")) ??
      cleanPath(request.headers.get("referer")) ??
      "/";

    // Disregard internal admin routes or api telemetry routes
    if (path.startsWith("/admin") || path.startsWith("/api")) {
      return NextResponse.json({ success: true, ignored: true });
    }

    const isCrew =
      body.viewType === "crew" ||
      searchParams.get("viewType") === "crew" ||
      path.startsWith("/entry");

    const viewType: ViewType = isCrew ? "crew" : "fan";

    const userAgent = (request.headers.get("user-agent") || "unknown").slice(0, 300);

    const userAgentHash = hashUserAgentAndIp(userAgent, ip);
    if (userAgentHash === null) {
      // No secret configured: record nothing rather than store a guessable hash.
      return NextResponse.json({ success: true, ignored: true });
    }

    const result = await recordPageView({
      path,
      viewType,
      userAgentHash,
      teamId: cleanId(body.teamId) ?? cleanId(searchParams.get("teamId")),
      gameId: cleanId(body.gameId) ?? cleanId(searchParams.get("gameId")),
    });

    return NextResponse.json({ success: true, id: result.id }, { status: 201 });
  } catch (error) {
    if (error instanceof RateLimitedError) {
      return NextResponse.json({ success: false }, { status: 429 });
    }
    console.error("Error recording telemetry page view:", error);
    // Non-blocking telemetry return 200 so clients never throw on beacon
    return NextResponse.json(
      { success: false, error: "Failed to record telemetry" },
      { status: 200 },
    );
  }
}
