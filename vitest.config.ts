import { defineConfig } from "vitest/config";
import path from "node:path";
import fs from "node:fs";

// .env.test points DATABASE_URL at an isolated `test` schema (same Postgres
// instance, via search_path) so resetDb()'s truncation can never touch the
// real dev data living in the `public` schema. See scripts/clone-test-schema.mjs.
const envPath = path.resolve(import.meta.dirname, ".env.test");
if (fs.existsSync(envPath)) {
  process.loadEnvFile(envPath);
}

export default defineConfig({
  // tsconfig keeps JSX untouched for Next.js; tell vitest to compile it itself so tests can import .tsx components.
  oxc: { jsx: { runtime: "automatic" } },
  test: {
    environment: "node",
    // The router-era search tests exercise the router design. The default design is Gemini-only,
    // and tests/unit/gemini-only-search.test.ts switches to it explicitly.
    env: {
      SEARCH_MODE: "router",
      // A throwaway key so crew-code encryption works in tests (64 hex characters).
      PIN_ENCRYPTION_KEY: "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef",
    },
    include: [
      "tests/unit/**/*.test.ts",
      "tests/integration/**/*.test.ts",
      "tests/contract/**/*.test.ts",
    ],
    // Integration/contract tests share one real Postgres DB (no per-file
    // isolated database) and each resets it in beforeEach — running test
    // files in parallel lets one file's reset wipe another's in-progress
    // data. TEST-014 ("fresh DB per test") holds within a file; across
    // files it requires this instead.
    fileParallelism: false,
  },
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "."),
    },
  },
});
