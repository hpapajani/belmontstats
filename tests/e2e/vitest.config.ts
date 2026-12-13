import { defineConfig } from "vitest/config";
import path from "node:path";
import fs from "node:fs";

const rootDir = path.resolve(import.meta.dirname, "../..");
const envPath = path.resolve(rootDir, ".env.test");
if (fs.existsSync(envPath)) {
  process.loadEnvFile(envPath);
}

export default defineConfig({
  test: {
    environment: "node",
    include: ["tests/e2e/**/*.test.ts"],
    fileParallelism: false,
    testTimeout: 30000,
  },
  resolve: {
    alias: {
      "@": rootDir,
    },
  },
});
