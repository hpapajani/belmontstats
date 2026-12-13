/**
 * Applies schema/migrations/2026-12-admin-overhaul.sql to whichever database
 * schema DATABASE_URL points at.
 *
 *   Test schema (safe, done by Claude):  npm run migrate:admin-overhaul:test
 *   Real database (OWNER runs this):     npm run migrate:admin-overhaul
 *
 * The SQL is additive and uses IF NOT EXISTS, so running it twice is harmless.
 */
import fs from "node:fs";
import path from "node:path";
import postgres from "postgres";

if (!process.env.DATABASE_URL) {
  throw new Error("DATABASE_URL environment variable is required");
}
const sql = postgres(process.env.DATABASE_URL, { max: 1 });
const file = path.resolve(import.meta.dirname, "../schema/migrations/2026-12-admin-overhaul.sql");

async function main() {
  const rows = await sql<{ schema: string }[]>`SELECT current_schema() AS schema`;
  console.log(`Applying migration to schema: ${rows[0]?.schema}`);
  await sql.unsafe(fs.readFileSync(file, "utf8"));
  console.log("Done.");
  await sql.end();
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
