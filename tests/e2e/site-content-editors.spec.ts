import { test, expect, type Page } from "@playwright/test";
import crypto from "node:crypto";
import postgres from "postgres";
import { makePng } from "./helpers/png";

/**
 * Browser tests for the three site content editors: team hero, homepage carousel, About page.
 * Runs against the isolated test database (.env.test). The uploads go to the real Vercel Blob store
 * (BLOB_READ_WRITE_TOKEN in .env.local) and are deleted again by the test.
 */

function adminCookie(): string {
  const issuedAt = Date.now().toString();
  const signature = crypto.createHmac("sha256", process.env.ADMIN_SECRET!).update(issuedAt).digest("hex");
  return `${issuedAt}.${signature}`;
}

const sql = postgres(process.env.DATABASE_URL!);
const idOf = async (query: PromiseLike<unknown>) => ((await query) as { id: string }[])[0]!.id;
const TAG = `S${Date.now() % 100000}`;
let seasonOld: string, seasonNew: string, teamOld: string, teamNew: string;

test.beforeAll(async () => {
  await sql`DELETE FROM hero_slide`;
  await sql`DELETE FROM site_page WHERE slug = 'about'`;
  seasonOld = await idOf(sql`INSERT INTO season (label, start_date, end_date, season_type) VALUES (${"2025 " + TAG}, '2025-09-01', '2025-11-30', 'fall') RETURNING id`);
  seasonNew = await idOf(sql`INSERT INTO season (label, start_date, end_date, season_type) VALUES (${"2026 " + TAG}, '2026-09-01', '2026-11-30', 'fall') RETURNING id`);
  // An unusual sport/gender pair is not needed: a unique season pair keeps this program separate from other data.
  teamOld = await idOf(sql`INSERT INTO team (sport, gender, season_id, hero_desktop_url, hero_mobile_url) VALUES ('lacrosse', 'girls', ${seasonOld}, '/images/hero/hero-1.webp', '/images/hero/hero-2.webp') RETURNING id`);
  teamNew = await idOf(sql`INSERT INTO team (sport, gender, season_id) VALUES ('lacrosse', 'girls', ${seasonNew}) RETURNING id`);
});

test.afterAll(async () => {
  await sql`DELETE FROM hero_slide`;
  await sql`DELETE FROM site_page WHERE slug = 'about'`;
  await sql`DELETE FROM team WHERE id IN (${teamOld}, ${teamNew})`;
  await sql`DELETE FROM season WHERE id IN (${seasonOld}, ${seasonNew})`;
  await sql.end();
});

test.beforeEach(async ({ context }) => {
  await context.addCookies([{ name: "admin_session", value: adminCookie(), url: "http://localhost:3001" }]);
});

/** Phone checks on the current screen: no sideways scrolling, every button/link/input at least 44 px tall. */
async function phoneProblems(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const out: string[] = [];
    if (document.documentElement.scrollWidth > window.innerWidth + 1) out.push(`sideways scroll: ${document.documentElement.scrollWidth}px on a ${window.innerWidth}px screen`);
    for (const el of document.querySelectorAll<HTMLElement>("button, a[href], input:not([type=hidden]):not([type=file]), textarea, select, [role=slider]")) {
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      if (el.closest("nextjs-portal, [data-nextjs-toast], [data-sonner-toast]")) continue;
      if (r.height < 43.5) out.push(`small tap target (${Math.round(r.width)}x${Math.round(r.height)}): "${(el.textContent || el.getAttribute("aria-label") || el.tagName).trim().slice(0, 40)}"`);
    }
    return out;
  });
}

test("team hero: inherits, uploads two crops, shows on the public page, removes", async ({ page, context, request }) => {
  test.setTimeout(180_000);

  // Logged out: no pencil on the team page.
  const anon = await context.browser()!.newContext();
  const anonPage = await anon.newPage();
  await anonPage.goto(`http://localhost:3001/team/${teamNew}`);
  await anonPage.waitForTimeout(1500);
  await expect(anonPage.getByLabel("Edit this team's hero photo")).toHaveCount(0);
  await anon.close();

  // Admin: pencil shows, and the public page borrows 2025's photo for 2026 with NO label on the page.
  await page.goto(`/team/${teamNew}`);
  await expect(page.getByLabel("Edit this team's hero photo")).toBeVisible({ timeout: 15_000 });
  await expect(page.locator("header picture img").first()).toHaveAttribute("src", "/images/hero/hero-2.webp"); // the phone crop of 2025
  await expect(page.getByText(/Not set/)).toHaveCount(0);

  // The editor says where the picture comes from.
  await page.getByLabel("Edit this team's hero photo").click();
  await expect(page).toHaveURL(new RegExp(`/admin/teams/${teamNew}/hero`));
  await expect(page.getByText(`Not set. Showing the 2025 ${TAG} background`)).toBeVisible();

  // Upload one photo, crop twice, save.
  await page.locator("input[type=file]").setInputFiles({ name: "h.png", mimeType: "image/png", buffer: makePng(2000, 1000) });
  await expect(page.getByRole("slider", { name: /Desktop crop frame/ })).toBeVisible();
  await page.getByRole("button", { name: "Phone crop" }).click();
  await expect(page.getByRole("slider", { name: /Phone crop frame/ })).toBeVisible();
  await page.screenshot({ path: "test-results/site-hero-crop.png", fullPage: true });
  await page.getByRole("button", { name: "Save hero" }).click();
  await expect(page.getByText("Hero saved.")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole("button", { name: "View on site" })).toBeVisible();
  await expect(page.getByText("Set for this season")).toBeVisible({ timeout: 15_000 });

  const [row] = await sql`SELECT hero_desktop_url d, hero_mobile_url m FROM team WHERE id = ${teamNew}`;
  expect(row!.d).toMatch(/blob\.vercel-storage\.com/);
  expect(row!.m).not.toBe(row!.d);
  for (const url of [row!.d, row!.m]) {
    const res = await request.get(url);
    expect(res.status()).toBe(200);
    expect(res.headers()["content-type"]).toContain("image/webp");
  }

  // Public page now uses the new files (phone crop is the <img>, desktop crop is the <source>).
  await page.goto(`/team/${teamNew}`);
  await expect(page.locator("header picture img").first()).toHaveAttribute("src", row!.m);
  await expect(page.locator("header picture source").first()).toHaveAttribute("srcset", row!.d);
  await page.screenshot({ path: "test-results/site-hero-public.png" });

  // Remove it again (deletes the files); the season goes back to borrowing 2025's.
  await page.goto(`/admin/teams/${teamNew}/hero`);
  await page.getByRole("button", { name: "Remove hero" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Remove hero" }).click();
  await expect(page.getByText(`Not set. Showing the 2025 ${TAG} background`)).toBeVisible({ timeout: 15_000 });
  const [after] = await sql`SELECT hero_desktop_url d FROM team WHERE id = ${teamNew}`;
  expect(after!.d).toBeNull();
});

test("carousel: reorder, remove with Undo, remove for good, add a slide, empty state", async ({ page, request }) => {
  test.setTimeout(240_000);
  await sql`DELETE FROM hero_slide`;
  for (const [i, n] of [1, 2, 3].entries()) {
    await sql`INSERT INTO hero_slide (desktop_url, mobile_url, position) VALUES (${`/images/hero/hero-${n}.webp`}, ${`/images/hero/hero-${n}.webp`}, ${i})`;
  }
  const order = async () => (await sql`SELECT desktop_url FROM hero_slide WHERE active ORDER BY position`).map((r) => (r.desktop_url as string).replace(/\D/g, "").slice(-1));

  // The pencil on the homepage leads here.
  await page.goto("/");
  await expect(page.getByLabel("Edit the homepage carousel")).toBeVisible({ timeout: 15_000 });
  await page.getByLabel("Edit the homepage carousel").click();
  await expect(page.getByText("Slide 1 of 3")).toBeVisible();
  await page.waitForLoadState("networkidle"); // buttons only work once the page's JavaScript has loaded
  await expect(page.getByRole("button", { name: "Move slide 1 up" })).toBeDisabled(); // first slide
  await expect(page.getByRole("button", { name: "Move slide 3 down" })).toBeDisabled(); // last slide

  // Reorder: Move slide 1 down.
  await page.getByRole("button", { name: "Move slide 1 down" }).click();
  await expect.poll(order).toEqual(["2", "1", "3"]);
  // Wait for the screen itself to redraw in the new order (the database changes a moment before the page does).
  const firstThumb = page.locator("main li img").first();
  await expect(firstThumb).toHaveAttribute("src", "/images/hero/hero-2.webp");

  // Remove slide 1 (hero-2) and Undo it.
  await page.getByRole("button", { name: "Remove slide 1" }).click();
  await expect(page.getByText("Slide 1 removed.")).toBeVisible();
  await expect.poll(order).toEqual(["1", "3"]);
  await page.getByRole("button", { name: "Undo" }).click();
  await expect.poll(order).toEqual(["2", "1", "3"]);
  await expect(page.getByText("Slide 3 of 3")).toBeVisible(); // the list shows all three again
  await expect(firstThumb).toHaveAttribute("src", "/images/hero/hero-2.webp");

  // Remove it and let the Undo window pass: the row is erased for good.
  await page.getByRole("button", { name: "Remove slide 3" }).click();
  await expect.poll(async () => (await sql`SELECT count(*)::int n FROM hero_slide`)[0]!.n, { timeout: 20_000 }).toBe(2);

  // Add a slide with a description.
  await page.getByRole("button", { name: /Add slide/ }).or(page.locator("label", { hasText: "Add slide" })).first().waitFor();
  await page.locator("input[type=file]").first().setInputFiles({ name: "s.png", mimeType: "image/png", buffer: makePng(2000, 1000) });
  await page.getByLabel("Describe this photo (optional)").first().fill("Team huddle");
  await page.getByRole("button", { name: "Save slide" }).click();
  await expect(page.getByText("Slide added.")).toBeVisible({ timeout: 30_000 });
  const [added] = await sql`SELECT id, desktop_url d, mobile_url m, alt_text FROM hero_slide ORDER BY position DESC LIMIT 1`;
  expect(added!.alt_text).toBe("Team huddle");
  expect(added!.d).toMatch(/blob\.vercel-storage\.com/);
  expect((await request.get(added!.d)).status()).toBe(200);

  // The homepage uses the slides in order, with the phone crop as <img> and the desktop crop as <source>.
  await page.goto("/");
  const first = (await sql`SELECT desktop_url d, mobile_url m FROM hero_slide WHERE active ORDER BY position LIMIT 1`)[0]!;
  await expect(page.locator("section.photo-band picture img").first()).toHaveAttribute("src", first.m);
  await expect(page.locator("section.photo-band picture source").first()).toHaveAttribute("srcset", first.d);

  // Clean up the uploaded files (hide, then purge, the way the editor does).
  await page.request.delete(`/api/admin/hero-slides/${added!.id}`);
  await page.request.delete(`/api/admin/hero-slides/${added!.id}?purge=1`);
  expect((await request.get(added!.d)).status()).not.toBe(200);

  // Zero slides: the hero band is a plain banner (no photo), and the editor explains it.
  await sql`DELETE FROM hero_slide`;
  await page.goto("/");
  await expect(page.locator("section.photo-band picture")).toHaveCount(0);
  await page.goto("/admin/site/carousel");
  await expect(page.getByText("No slides. The homepage shows a plain banner.")).toBeVisible();
});

test("About: markdown to cards, short-row warning, equal widths, save, fixed disclaimer, phone message", async ({ page }) => {
  test.setTimeout(180_000);
  await page.goto("/about");
  await expect(page.getByLabel("Edit the About page")).toBeVisible({ timeout: 15_000 });
  await expect(page.getByRole("heading", { name: "About Belmont Stats" })).toBeVisible(); // built-in text before any edit
  await page.getByLabel("Edit the About page").click();

  const body = "| **Alpha** one | **Beta** two | **Gamma** three |\n|---|---|---|\n| **Delta** four | **Epsilon** five |\n\n## Panel A\nFirst text\n\n---\n\n## Panel B\nSecond text";
  await page.getByLabel("Title", { exact: true }).fill(`About ${TAG}`);
  await page.getByLabel("Version label").fill("Release test");
  await page.getByLabel("Markdown").fill(body);
  await expect(page.getByText("Showing unsaved changes")).toBeVisible();
  await expect(page.getByText("Row 2 has 2 cells but the header has 3. Only the filled cells are shown.")).toBeVisible();
  await expect(page.getByText("The community disclaimer is added below automatically.")).toBeVisible();
  await page.screenshot({ path: "test-results/site-about-editor.png", fullPage: true });
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByText("Saved.", { exact: true })).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText("All changes saved.")).toBeVisible();

  // Public page: cards, two equal-width cards in the short row, two panels, the disclaimer still there.
  await page.goto("/about");
  await expect(page.getByRole("heading", { name: `About ${TAG}` })).toBeVisible();
  await expect(page.getByText("Release test")).toBeVisible();
  for (const name of ["Alpha", "Beta", "Gamma", "Delta", "Epsilon", "Panel A", "Panel B"]) await expect(page.getByRole("heading", { name })).toBeVisible();
  const delta = (await page.getByRole("heading", { name: "Delta" }).locator("xpath=..").boundingBox())!;
  const epsilon = (await page.getByRole("heading", { name: "Epsilon" }).locator("xpath=..").boundingBox())!;
  expect(Math.abs(delta.width - epsilon.width)).toBeLessThan(2); // equal split
  const alpha = (await page.getByRole("heading", { name: "Alpha" }).locator("xpath=..").boundingBox())!;
  expect(delta.width).toBeGreaterThan(alpha.width * 1.3); // two cards are wider than three
  expect(await page.getByRole("heading", { name: "Panel A" }).locator("xpath=ancestor::section[1]").getByRole("heading", { name: "Panel B" }).count()).toBe(0); // separate panels
  await expect(page.getByRole("heading", { name: "Community disclaimer" })).toBeVisible();
  await page.screenshot({ path: "test-results/site-about-public.png", fullPage: true });

  // Phone: the editor is replaced by a short message.
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/admin/site/about");
  await expect(page.getByText("Open this page on a laptop to edit About.")).toBeVisible();
  await expect(page.getByLabel("Markdown")).toBeHidden();
  expect(await phoneProblems(page)).toEqual([]);
});

test("phone (375px): hero editor and carousel manager have no sideways scroll and 44px tap targets", async ({ page }) => {
  test.setTimeout(120_000);
  await sql`DELETE FROM hero_slide`;
  await sql`INSERT INTO hero_slide (desktop_url, mobile_url, position) VALUES ('/images/hero/hero-1.webp', '/images/hero/hero-1.webp', 0), ('/images/hero/hero-2.webp', '/images/hero/hero-2.webp', 1)`;
  await page.setViewportSize({ width: 375, height: 812 });

  await page.goto(`/admin/teams/${teamNew}/hero`);
  await expect(page.getByText(/Not set/)).toBeVisible();
  expect(await phoneProblems(page)).toEqual([]);
  await page.locator("input[type=file]").setInputFiles({ name: "h.png", mimeType: "image/png", buffer: makePng(2000, 1000) });
  await expect(page.getByRole("button", { name: "Save hero" })).toBeVisible();
  expect(await phoneProblems(page)).toEqual([]);
  await page.screenshot({ path: "test-results/site-hero-phone.png", fullPage: true });

  await page.goto("/admin/site/carousel");
  await expect(page.getByText("Slide 1 of 2")).toBeVisible();
  expect(await phoneProblems(page)).toEqual([]);
  await page.screenshot({ path: "test-results/site-carousel-phone.png", fullPage: true });
});
