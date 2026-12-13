import { beforeEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { contributionRecord } from "@/schema";
import { revokeAndReissuePin } from "@/lib/db/admin-games";
import { assertValidPin } from "@/lib/auth/pin";
import { InvalidPinError, RecordNotFoundError } from "@/lib/errors";
import { resetDb } from "../helpers/db";
import { seedGame } from "../helpers/seed";

/** T061 — a revoked PIN must reject further entry-form submissions (FR-008). */
describe("revokeAndReissuePin", () => {
  beforeEach(async () => {
    await resetDb();
  });

  it("rejects further entry-form submissions using the old pin", async () => {
    const { gameId, pin } = await seedGame({
      sport: "soccer",
      gender: "boys",
    });
    await revokeAndReissuePin(gameId, "127.0.0.1");

    await expect(assertValidPin(gameId, pin)).rejects.toThrow(InvalidPinError);
  });

  it("accepts entry-form submissions using the newly issued pin", async () => {
    const { gameId } = await seedGame({ sport: "soccer", gender: "boys" });
    const { newPin } = await revokeAndReissuePin(gameId, "127.0.0.1");

    await expect(assertValidPin(gameId, newPin)).resolves.toBeUndefined();
  });

  it("logs a revoke ContributionRecord for the audit trail (ARCH-002)", async () => {
    const { gameId } = await seedGame({ sport: "soccer", gender: "boys" });
    await revokeAndReissuePin(gameId, "203.0.113.5");

    const rows = await db
      .select()
      .from(contributionRecord)
      .where(eq(contributionRecord.gameId, gameId));
    expect(rows).toHaveLength(1);
    expect(rows[0]?.action).toBe("revoke");
    expect(rows[0]?.contributorName).toBe("admin");
    expect(rows[0]?.ipAddress).toBe("203.0.113.5");
  });

  it("throws RecordNotFoundError for a nonexistent game", async () => {
    await expect(
      revokeAndReissuePin("00000000-0000-0000-0000-000000000000", "127.0.0.1"),
    ).rejects.toThrow(RecordNotFoundError);
  });
});
