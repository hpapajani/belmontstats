import { beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db/client";
import { rateLimitBucket } from "@/schema";
import { assertNotRateLimited } from "@/lib/auth/rate-limit";
import { RateLimitedError } from "@/lib/errors";

/**
 * T027 — moved from a mocked Redis unit test to a Postgres-backed
 * integration test (TEST-014 fresh DB) after the 2026-09-07 decision to
 * drop the Redis dependency in favor of the DB this project already runs.
 */
describe("assertNotRateLimited", () => {
  beforeEach(async () => {
    await db.delete(rateLimitBucket);
  });

  it("allows requests up to the limit, then throws", async () => {
    const rule = { limit: 3, windowSeconds: 60 };
    await assertNotRateLimited("test", "1.2.3.4", rule);
    await assertNotRateLimited("test", "1.2.3.4", rule);
    await assertNotRateLimited("test", "1.2.3.4", rule);

    await expect(assertNotRateLimited("test", "1.2.3.4", rule)).rejects.toThrow(
      RateLimitedError,
    );
  });

  it("tracks different identifiers independently", async () => {
    const rule = { limit: 1, windowSeconds: 60 };
    await assertNotRateLimited("test", "1.1.1.1", rule);

    await expect(assertNotRateLimited("test", "1.1.1.1", rule)).rejects.toThrow(
      RateLimitedError,
    );
    await expect(
      assertNotRateLimited("test", "2.2.2.2", rule),
    ).resolves.toBeUndefined();
  });

  it("tracks different scopes independently for the same identifier", async () => {
    const rule = { limit: 1, windowSeconds: 60 };
    await assertNotRateLimited("admin-login", "1.2.3.4", rule);

    await expect(
      assertNotRateLimited("search", "1.2.3.4", rule),
    ).resolves.toBeUndefined();
  });
});
