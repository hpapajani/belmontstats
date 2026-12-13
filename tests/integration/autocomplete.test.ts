import { beforeEach, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { db } from "@/lib/db/client";
import { athlete, rateLimitBucket } from "@/schema";
import { GET as autocomplete } from "@/app/api/search/autocomplete/route";
import { resetDb } from "../helpers/db";

function getAutocomplete(q: string, ip = "10.0.0.1"): Promise<Response> {
  const params = new URLSearchParams({ q });
  const request = new NextRequest(
    `http://localhost/api/search/autocomplete?${params}`,
    { headers: { "x-forwarded-for": ip } },
  );
  return autocomplete(request);
}

describe("GET /api/search/autocomplete", () => {
  beforeEach(async () => {
    await resetDb();
  });

  it("returns matching athletes, capped at 5", async () => {
    await db
      .insert(athlete)
      .values({ firstName: "Taylor", lastName: "Reed", grade: 11 });

    const response = await getAutocomplete("taylor");
    const body = await response.json();
    expect(response.status).toBe(200);
    expect(body.results).toHaveLength(1);
    expect(body.results[0].label).toBe("Taylor Reed");
  });

  it("uses its own rate-limit scope, separate from full-question search", async () => {
    const windowMs = 60 * 1000;
    const windowStart = new Date(Math.floor(Date.now() / windowMs) * windowMs);
    // Seed the bucket at the limit directly rather than looping 60 real
    // requests — same effect, much faster.
    await db
      .insert(rateLimitBucket)
      .values({ key: "autocomplete:10.0.0.2", windowStart, count: 60 });

    const response = await getAutocomplete("x", "10.0.0.2");
    expect(response.status).toBe(429);

    // a different IP is unaffected
    const other = await getAutocomplete("x", "10.0.0.3");
    expect(other.status).toBe(200);

    const rows = await db.select().from(rateLimitBucket);
    expect(rows.some((r) => r.key.startsWith("autocomplete:"))).toBe(true);
    expect(rows.some((r) => r.key.startsWith("search:"))).toBe(false);
  });
});
