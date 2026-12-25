import { test, expect } from "@playwright/test";
import crypto from "node:crypto";
import postgres from "postgres";

function buildSessionCookieValue(): string {
  const issuedAt = Date.now().toString();
  const signature = crypto
    .createHmac("sha256", process.env.ADMIN_SECRET!)
    .update(issuedAt)
    .digest("hex");
  return `${issuedAt}.${signature}`;
}

/** 003-v3-roadmap/class-year-alumni-model User Story 1: enter a classYear, see the computed grade preview. */
test.describe("Admin roster — class year", () => {
  let teamId: string;
  const sql = postgres(process.env.DATABASE_URL!);

  test.beforeAll(async () => {
    const [seasonRow] = await sql`
      INSERT INTO season (label, start_date, end_date, season_type)
      VALUES ('E2E Fall', '2026-09-01', '2026-11-15', 'fall')
      RETURNING id
    `;
    const [teamRow] = await sql`
      INSERT INTO team (sport, gender, season_id)
      VALUES ('soccer', 'girls', ${seasonRow!.id})
      RETURNING id
    `;
    teamId = teamRow!.id;
  });

  test.afterAll(async () => {
    await sql`DELETE FROM roster_entry WHERE team_id = ${teamId}`;
    await sql`DELETE FROM team WHERE id = ${teamId}`;
    await sql.end();
  });

  test.beforeEach(async ({ context }) => {
    await context.addCookies([
      {
        name: "admin_session",
        value: buildSessionCookieValue(),
        url: "http://localhost:3001",
      },
    ]);
  });

  test("entering a graduation year shows a live computed grade preview", async ({
    page,
  }) => {
    await page.goto(`/admin/rosters?teamId=${teamId}`);

    const nextYear = new Date().getUTCFullYear() + 1;
    await page.getByRole("textbox", { name: "First name" }).fill("Playwright");
    await page.getByRole("textbox", { name: "Last name" }).fill("Tester");
    // Label was "Grad. year (optional)" at this test's original writing;
    // classYear later became the sole, required input for roster creation
    // (grade editing removed entirely) — label text updated to match.
    await page.getByRole("spinbutton", { name: "Grad. year" }).fill(String(nextYear));

    await expect(page.getByText(/Grade \d+/)).toBeVisible();
  });
});
