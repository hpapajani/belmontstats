import { test, expect, type Page } from "@playwright/test";
import crypto from "node:crypto";
import postgres from "postgres";

/**
 * Full admin journey on a PHONE-sized screen (375 x 812, touch): roster -> athlete page -> duplicates ->
 * merge comparison -> confirm -> merge history -> undo. It also measures phone polish on every screen:
 * no sideways scrolling and tap targets of at least 44 px (DESIGN.md "Phone floor").
 * Runs against the isolated test schema (.env.test), never real data.
 */

function adminCookie(): string {
  const issuedAt = Date.now().toString();
  const signature = crypto.createHmac("sha256", process.env.ADMIN_SECRET!).update(issuedAt).digest("hex");
  return `${issuedAt}.${signature}`;
}

const SHOTS = process.env.SHOT_DIR ?? "test-results/athlete-journey";
const sql = postgres(process.env.DATABASE_URL!);
/** Runs an INSERT ... RETURNING id query and gives back that id. */
const idOf = async (query: PromiseLike<unknown>) => ((await query) as { id: string }[])[0]!.id;
const TAG = `J${Date.now() % 100000}`; // keeps names unique so a leftover from a crashed run can't confuse this one

let teamId: string;
let seasonId: string;
let mayaId: string;
let maiaId: string;
const gameIds: string[] = [];

test.use({ viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true });

test.beforeAll(async () => {
  const year = new Date().getUTCFullYear() + 1;
  seasonId = await idOf(sql`INSERT INTO season (label, start_date, end_date, season_type) VALUES ('Journey Fall', '2026-09-01', '2026-11-15', 'fall') RETURNING id`);
  teamId = await idOf(sql`INSERT INTO team (sport, gender, season_id) VALUES ('soccer', 'girls', ${seasonId}) RETURNING id`);
  mayaId = await idOf(sql`INSERT INTO athlete (first_name, last_name, class_year) VALUES (${"Maya" + TAG}, 'Chen', ${year}) RETURNING id`);
  maiaId = await idOf(sql`INSERT INTO athlete (first_name, last_name, class_year) VALUES (${"Maia" + TAG}, 'Chen', ${year}) RETURNING id`);
  await sql`INSERT INTO roster_entry (athlete_id, team_id) VALUES (${mayaId}, ${teamId}), (${maiaId}, ${teamId})`;
  for (const [i, opp] of ["Newton", "Brookline", "Waltham"].entries()) {
    const [g] = await sql`INSERT INTO game (team_id, opponent, date, home_away, pin_hash) VALUES (${teamId}, ${opp}, ${"2026-10-0" + (i + 1)}, 'home', 'x') RETURNING id`;
    gameIds.push(g!.id);
  }
  // game 0: only Maya; game 1: only Maia; game 2: BOTH (a conflict)
  await sql`INSERT INTO game_stat_invasion (game_id, athlete_id, goals, assists, shots, saves) VALUES
    (${gameIds[0]!}, ${mayaId}, 1, 0, 3, 0), (${gameIds[1]!}, ${maiaId}, 2, 1, 4, 0),
    (${gameIds[2]!}, ${mayaId}, 2, 1, 5, 0), (${gameIds[2]!}, ${maiaId}, 1, 0, 2, 0)`;
});

test.afterAll(async () => {
  await sql`DELETE FROM contribution_record WHERE resource LIKE ${"%" + mayaId + "%"} OR resource LIKE ${"%" + maiaId + "%"}`;
  await sql`DELETE FROM merge_log WHERE survivor_id IN (${mayaId}, ${maiaId}) OR loser_id IN (${mayaId}, ${maiaId})`;
  await sql`DELETE FROM game_stat_invasion WHERE athlete_id IN (${mayaId}, ${maiaId})`;
  await sql`DELETE FROM athlete_nickname WHERE athlete_id IN (${mayaId}, ${maiaId})`;
  await sql`DELETE FROM roster_entry WHERE team_id = ${teamId}`;
  await sql`DELETE FROM game WHERE team_id = ${teamId}`;
  await sql`DELETE FROM athlete WHERE id IN (${mayaId}, ${maiaId})`;
  await sql`DELETE FROM team WHERE id = ${teamId}`;
  await sql`DELETE FROM season WHERE id = ${seasonId}`;
  await sql.end();
});

/** Phone polish checks on whatever screen is showing. Returns problems (empty = clean). */
async function phoneAudit(page: Page, name: string): Promise<string[]> {
  const problems = await page.evaluate(() => {
    const out: string[] = [];
    // 1. Sideways scrolling: the page must not be wider than the screen.
    if (document.documentElement.scrollWidth > window.innerWidth + 1) {
      out.push(`sideways scroll: page is ${document.documentElement.scrollWidth}px wide on a ${window.innerWidth}px screen`);
    }
    // 2. Tap targets: every visible button, link, input and radio should be at least 44 px tall (and wide, for buttons/links).
    const label = (el: Element) => (el.textContent || el.getAttribute("aria-label") || el.getAttribute("name") || el.tagName).trim().slice(0, 40);
    for (const el of document.querySelectorAll<HTMLElement>("button, a[href], input:not([type=hidden]):not([type=file]), select, [role=slider]")) {
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue; // not shown
      if (el.closest("nextjs-portal, [data-nextjs-toast]")) continue; // the dev-mode overlay is not ours
      const isCheck = el instanceof HTMLInputElement && (el.type === "radio" || el.type === "checkbox");
      // A checkbox/radio sits inside a label that is the real tap area; measure the label instead.
      const target = isCheck ? (el.closest("label") ?? el) : el;
      const t = target.getBoundingClientRect();
      if (t.height < 43.5) out.push(`small tap target (${Math.round(t.width)}x${Math.round(t.height)}): "${label(target)}"`);
    }
    // 3. Anything poking out of the right edge.
    for (const el of document.querySelectorAll<HTMLElement>("main *")) {
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.right > window.innerWidth + 1 && getComputedStyle(el).position !== "fixed") {
        out.push(`overflows right edge by ${Math.round(r.right - window.innerWidth)}px: <${el.tagName.toLowerCase()}> "${label(el)}"`);
        break;
      }
    }
    return out;
  });
  await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true });
  return problems;
}

test("phone journey: roster -> profile -> compare -> merge -> undo", async ({ page, context }) => {
  test.setTimeout(240_000);
  await context.addCookies([{ name: "admin_session", value: adminCookie(), url: "http://localhost:3001" }]);
  const report: Record<string, string[]> = {};

  // 1. Roster: find Maya and tap "Profile".
  await page.goto(`/admin/rosters?teamId=${teamId}`);
  await expect(page.getByText(`Maya${TAG} Chen`)).toBeVisible({ timeout: 60_000 });
  report["1 roster"] = await phoneAudit(page, "1-roster");
  await page.getByRole("listitem").filter({ hasText: `Maya${TAG} Chen` }).getByRole("link", { name: "Profile" }).click();

  // 2. Athlete page.
  await expect(page.getByRole("heading", { level: 1, name: `Maya${TAG} Chen` })).toBeVisible({ timeout: 60_000 });
  await expect(page.getByText("Possible duplicates")).toBeVisible();
  await expect(page.getByText(`Maia${TAG} Chen`)).toBeVisible(); // the near-duplicate is suggested
  report["2 athlete page"] = await phoneAudit(page, "2-athlete-page");

  // Edit the nickname and watch the live preview update (no save needed).
  await page.getByLabel("New nickname").fill("The Wall");
  await page.getByRole("button", { name: "Add nickname" }).click();
  await expect(page.getByText("“The Wall”")).toBeVisible();
  await page.getByRole("button", { name: "Phone", exact: true }).click();
  report["2b phone preview"] = await phoneAudit(page, "2b-phone-preview");

  // 3. Compare & merge.
  await page.getByRole("link", { name: /Compare/ }).first().click();
  await expect(page.getByRole("heading", { level: 1, name: "Merge athletes" })).toBeVisible({ timeout: 60_000 });
  await expect(page.getByText("1 to decide")).toBeVisible();
  report["3 merge compare"] = await phoneAudit(page, "3-merge-compare");

  // Choose "Add together" for the one conflicting game, then Merge.
  await page.getByText("Add together").click();
  await page.getByRole("button", { name: "Merge 2 athletes" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("heading")).toContainText(`Maia${TAG} Chen into Maya${TAG} Chen`);
  report["4 confirm dialog"] = await phoneAudit(page, "4-confirm");
  await dialog.getByRole("button", { name: "Merge athletes" }).click();

  // 5. Back on the kept athlete's page, with history and Undo.
  await expect(page.getByRole("heading", { level: 1, name: `Maya${TAG} Chen` })).toBeVisible({ timeout: 90_000 });
  await expect(page.getByRole("heading", { name: "Merge history" })).toBeVisible({ timeout: 30_000 });
  report["5 after merge"] = await phoneAudit(page, "5-after-merge");
  const [row] = await sql`SELECT count(*)::int AS n FROM athlete WHERE id = ${maiaId}`;
  expect(row!.n).toBe(0); // the duplicate is really gone
  const [summed] = await sql`SELECT goals FROM game_stat_invasion WHERE athlete_id = ${mayaId} AND game_id = ${gameIds[2]!}`;
  expect(summed!.goals).toBe(3); // 2 + 1 added together

  // 6. Undo.
  await page.getByRole("button", { name: "Undo merge" }).click();
  // Wait for the undo to really finish (poll the database), and show the on-screen message if it fails.
  let back = 0;
  for (let i = 0; i < 40 && back === 0; i++) {
    await page.waitForTimeout(1000);
    const [r] = await sql`SELECT count(*)::int AS n FROM athlete WHERE id = ${maiaId}`;
    back = r!.n;
  }
  const toastText = await page.locator("[data-sonner-toast]").allInnerTexts();
  console.log("Toasts after Undo:", JSON.stringify(toastText));
  expect(back).toBe(1);
  await expect(page.getByText(`Maia${TAG} Chen`).first()).toBeVisible();
  const [restored] = await sql`SELECT count(*)::int AS n FROM game_stat_invasion WHERE athlete_id = ${maiaId}`;
  expect(restored!.n).toBe(2); // the loser's two stat rows are back
  const [mayaGoals] = await sql`SELECT goals FROM game_stat_invasion WHERE athlete_id = ${mayaId} AND game_id = ${gameIds[2]!}`;
  expect(mayaGoals!.goals).toBe(2); // and Maya's own game is back to what it was before "add together"

  // Print the polish report (also saved with the screenshots).
  const lines = Object.entries(report).map(([screen, problems]) => `${screen}: ${problems.length === 0 ? "clean" : "\n   - " + problems.join("\n   - ")}`);
  console.log("\nPHONE POLISH REPORT (375px)\n" + lines.join("\n"));
});
