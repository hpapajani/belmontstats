// Temporary: same as playwright.config.ts but drives the installed Google Chrome (Playwright's own browsers are not installed).
import base from "./playwright.config";
import { defineConfig } from "@playwright/test";
export default defineConfig({ ...base, reporter: "line", use: { ...base.use, channel: "chrome" }, projects: [{ name: "chrome", use: { channel: "chrome", viewport: { width: 1280, height: 720 } } }] });
