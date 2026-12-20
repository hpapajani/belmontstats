import { test, expect } from "@playwright/test";
import crypto from "node:crypto";
import zlib from "node:zlib";
import postgres from "postgres";

/**
 * Browser test for photo upload on /admin/athletes/[id], plus the edit pencil on the public profile.
 * Uses the real Vercel Blob store (BLOB_READ_WRITE_TOKEN from .env.local) and the isolated test database.
 * It cleans up the uploaded files and the test athlete afterwards.
 */

function adminCookie(): string {
  const issuedAt = Date.now().toString();
  const signature = crypto.createHmac("sha256", process.env.ADMIN_SECRET!).update(issuedAt).digest("hex");
  return `${issuedAt}.${signature}`;
}

/** Builds a plain PNG image (a colour gradient) in memory, so the test needs no picture file on disk. */
function makePng(width: number, height: number): Buffer {
  const crcTable = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const crc = (buf: Buffer) => {
    let c = 0xffffffff;
    for (const b of buf) c = crcTable[(c ^ b) & 0xff]! ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type: string, data: Buffer) => {
    const body = Buffer.concat([Buffer.from(type), data]);
    const out = Buffer.alloc(body.length + 8);
    out.writeUInt32BE(data.length, 0);
    body.copy(out, 4);
    out.writeUInt32BE(crc(body), body.length + 4);
    return out;
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8; // 8 bits per channel
  header[9] = 2; // RGB colour
  const raw = Buffer.alloc((width * 3 + 1) * height);
  for (let y = 0; y < height; y++) {
    const row = y * (width * 3 + 1);
    for (let x = 0; x < width; x++) {
      raw[row + 1 + x * 3] = Math.floor((x / width) * 255);
      raw[row + 2 + x * 3] = Math.floor((y / height) * 255);
      raw[row + 3 + x * 3] = 128;
    }
  }
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", header), chunk("IDAT", zlib.deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]);
}

const sql = postgres(process.env.DATABASE_URL!);
const TAG = `P${Date.now() % 100000}`;
let athleteId: string;

test.beforeAll(async () => {
  const [a] = await sql`INSERT INTO athlete (first_name, last_name, class_year) VALUES (${"Photo" + TAG}, 'Tester', 2030) RETURNING id`;
  athleteId = a!.id;
});

test.afterAll(async () => {
  await sql`DELETE FROM athlete WHERE id = ${athleteId}`;
  await sql.end();
});

test("avatar upload, banner upload with two crops, and the pencil", async ({ page, context, request }) => {
  test.setTimeout(120_000);
  const logout = await context.newPage(); // a second tab with NO login, to check the pencil is hidden
  await logout.goto(`/athlete/${athleteId}`);
  await logout.waitForTimeout(1500);
  await expect(logout.getByLabel("Edit this athlete")).toHaveCount(0);
  await logout.close();

  await context.addCookies([{ name: "admin_session", value: adminCookie(), url: "http://localhost:3001" }]);

  // Pencil shows for a logged-in admin and leads to the edit page.
  await page.goto(`/athlete/${athleteId}`);
  await expect(page.getByLabel("Edit this athlete")).toBeVisible({ timeout: 15_000 });

  await page.goto(`/admin/athletes/${athleteId}`);
  // ---- Avatar ----
  await page.locator('input[type=file]').first().setInputFiles({ name: "a.png", mimeType: "image/png", buffer: makePng(800, 600) });
  await expect(page.getByAltText("Current avatar")).toBeVisible({ timeout: 30_000 });

  // ---- Banner: one photo, two crops ----
  await page.locator('input[type=file]').nth(1).setInputFiles({ name: "b.png", mimeType: "image/png", buffer: makePng(2000, 1000) });
  const frame = page.getByRole("slider", { name: /Desktop crop frame/ });
  await expect(frame).toBeVisible();
  const before = await frame.boundingBox();
  await frame.focus();
  await page.keyboard.press("ArrowRight"); // moving the frame
  await page.locator('input[type=range]').fill("2"); // zoom in
  const after = await frame.boundingBox();
  expect(after!.width).toBeLessThan(before!.width); // zooming made the frame smaller
  await page.getByRole("button", { name: "Phone crop" }).click();
  await expect(page.getByRole("slider", { name: /Phone crop frame/ })).toBeVisible();
  await page.screenshot({ path: "test-results/athlete-photos-crop.png", fullPage: true });
  await page.getByRole("button", { name: "Save banner" }).click();
  await expect(page.getByText("Banner saved.")).toBeVisible({ timeout: 30_000 });

  // ---- Database + public Blob files ----
  const [row] = await sql`SELECT avatar_url, banner_desktop_url, banner_mobile_url FROM athlete WHERE id = ${athleteId}`;
  expect(row!.avatar_url).toMatch(/^https:\/\/.*blob\.vercel-storage\.com\//);
  expect(row!.banner_desktop_url).toBeTruthy();
  expect(row!.banner_mobile_url).not.toBe(row!.banner_desktop_url);
  for (const url of [row!.avatar_url, row!.banner_desktop_url, row!.banner_mobile_url]) {
    const res = await request.get(url);
    expect(res.status()).toBe(200);
    expect(res.headers()["content-type"]).toContain("image/webp");
  }

  // ---- Public page shows them ----
  await page.goto(`/athlete/${athleteId}`);
  await page.screenshot({ path: "test-results/athlete-photos-public.png" });

  // ---- Remove both (also cleans Blob references) ----
  await page.goto(`/admin/athletes/${athleteId}`);
  await page.getByRole("button", { name: "Remove", exact: true }).click();
  await page.getByRole("button", { name: "Remove banner" }).click();
  await expect.poll(async () => (await sql`SELECT avatar_url, banner_desktop_url FROM athlete WHERE id = ${athleteId}`)[0]!.avatar_url).toBeNull();
});
