import { defineConfig, devices } from "@playwright/test";
import path from "node:path";
import fs from "node:fs";

// .env.test points DATABASE_URL at an isolated `test` schema (same Postgres
// instance, via search_path) so resetDb()'s truncation can never touch the
// real dev data living in the `public` schema. See scripts/clone-test-schema.mjs.
const envPath = path.resolve(import.meta.dirname, ".env.test");
if (fs.existsSync(envPath)) {
  process.loadEnvFile(envPath);
}

const E2E_PORT = 3001;

export default defineConfig({
  testDir: "./tests/e2e",
  // Specs seed/reset the same live DB the dev server writes to (no
  // per-test isolated database) — parallel spec files would clobber each
  // other's data, same reasoning as vitest.config.ts's fileParallelism.
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 2 : 0,
  reporter: "html",
  use: {
    baseURL: `http://localhost:${E2E_PORT}`,
    trace: "on-first-retry",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    // Deliberately its own port, separate from the port-3000 dev server a
    // human may be browsing — that one reads real `public`-schema data,
    // and must never be reused/driven by tests that reset the DB.
    command: `npm run dev -- --port ${E2E_PORT}`,
    url: `http://localhost:${E2E_PORT}`,
    reuseExistingServer: !process.env.CI,
    env: { ...process.env, DATABASE_URL: process.env.DATABASE_URL! },
  },
});
