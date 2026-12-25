import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

/** Helper: Calculate relative luminance of an sRGB hex color */
function hexToLuminance(hex: string): number {
  const clean = hex.replace("#", "");
  const r = parseInt(clean.substring(0, 2), 16) / 255;
  const g = parseInt(clean.substring(2, 4), 16) / 255;
  const b = parseInt(clean.substring(4, 6), 16) / 255;

  const toLinear = (c: number) =>
    c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);

  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
}

/** Helper: Calculate contrast ratio between two hex colors */
function contrastRatio(hex1: string, hex2: string): number {
  const lum1 = hexToLuminance(hex1);
  const lum2 = hexToLuminance(hex2);
  const brightest = Math.max(lum1, lum2);
  const darkest = Math.min(lum1, lum2);
  return (brightest + 0.05) / (darkest + 0.05);
}

// -----------------------------------------------------------------------------
// FEATURE 1: Brand Logo
// -----------------------------------------------------------------------------
describe("Tier 1 Feature 1 — Brand Logo", () => {
  const projectRoot = path.resolve(import.meta.dirname, "../..");
  const logoComponentPath = path.join(projectRoot, "components/logo.tsx");

  it("verifies the high-resolution mascot logo exists in public/images/", () => {
    const logoPath = path.join(projectRoot, "public/images/belmont-stats-logo.png");
    expect(fs.existsSync(logoPath)).toBe(true);
    const stats = fs.statSync(logoPath);
    expect(stats.size).toBeGreaterThan(10000); // a real asset, not an empty placeholder
  });

  it("verifies the application icon exists at app/icon.png", () => {
    const iconPath = path.join(projectRoot, "app/icon.png");
    expect(fs.existsSync(iconPath)).toBe(true);
    const stats = fs.statSync(iconPath);
    expect(stats.size).toBeGreaterThan(0);
  });

  it("renders Logo component referencing the official image path and alt text", () => {
    const content = fs.readFileSync(logoComponentPath, "utf-8");
    expect(content).toContain('src="/images/belmont-stats-logo.png"');
    expect(content).toContain("alt={`${schoolConfig.name} Stats Logo`}");
    expect(content).toContain("priority");
  });

  it("supports configurable size property with default fallback in Logo component", () => {
    const content = fs.readFileSync(logoComponentPath, "utf-8");
    expect(content).toContain("export function Logo({ size = 40 }");
    expect(content).toContain("width={size}");
    expect(content).toContain("height={size}");
  });

  it("renders a plain single-weight wordmark (school name and Stats), no tracked caps or mono label", () => {
    const content = fs.readFileSync(logoComponentPath, "utf-8");
    expect(content).toContain("{schoolConfig.name} Stats");
    expect(content).not.toContain("uppercase");
    expect(content).not.toContain("font-mono");
    expect(content).not.toContain("tracking-widest");
  });
});

// -----------------------------------------------------------------------------
// FEATURE 2: Marauder Theme Toggle
// -----------------------------------------------------------------------------
describe("Tier 1 Feature 2 — Marauder Theme Toggle", () => {
  const projectRoot = path.resolve(import.meta.dirname, "../..");
  const togglePath = path.join(projectRoot, "components/theme-toggle.tsx");

  it("provides accessible toggle button markup and ARIA attributes", () => {
    const content = fs.readFileSync(togglePath, "utf-8");
    expect(content).toContain('type="button"');
    expect(content).toContain('aria-label={isDark ? "Switch to light mode" : "Switch to dark mode"}');
    expect(content).toContain('title={isDark ? "Switch to light mode" : "Switch to dark mode"}');
  });

  it("persists user theme choice into localStorage and toggles document .dark class", () => {
    const content = fs.readFileSync(togglePath, "utf-8");
    expect(content).toContain('document.documentElement.classList.add("dark")');
    expect(content).toContain('document.documentElement.classList.remove("dark")');
    expect(content).toContain('localStorage.setItem("theme", "dark")');
    expect(content).toContain('localStorage.setItem("theme", "light")');
  });

  it("defines CSS variables for Marauder colorway in globals.css", () => {
    const cssPath = path.join(projectRoot, "app/globals.css");
    const content = fs.readFileSync(cssPath, "utf-8");
    expect(content).toContain("--color-navy: #28559b");
    expect(content).toContain("--color-maroon: #994564");
    expect(content).toContain("--color-amber: #fbbf24");
    expect(content).toContain("--color-gold: #f59e0b");
  });

  it("supports Tailwind dark variant in globals.css with semantic surfaces", () => {
    const cssPath = path.join(projectRoot, "app/globals.css");
    const content = fs.readFileSync(cssPath, "utf-8");
    expect(content).toContain("@custom-variant dark");
    expect(content).toContain(".dark {");
    expect(content).toContain("--bg: #0b1220");
    expect(content).toContain("--panel: #141c2c");
    expect(content).toContain("--text: #f2f4f8");
    expect(content).toContain("--surface: var(--panel)");
  });

  it("includes zero-flash inline theme initializer in root layout", () => {
    const layoutPath = path.join(projectRoot, "app/layout.tsx");
    const content = fs.readFileSync(layoutPath, "utf-8");
    expect(content).toMatch(/localStorage\.getItem\(["']theme["']\)/);
    expect(content).toContain("classList.add('dark')");
    expect(content).toContain("prefers-color-scheme: dark");
  });
});

// -----------------------------------------------------------------------------
// FEATURE 3: Dark Mode WCAG AA Red Loss Badge
// -----------------------------------------------------------------------------
describe("Tier 1 Feature 3 — WCAG AA Red Loss Badge", () => {
  const lightLossBg = "#fef2f2";
  const lightLossText = "#b91c1c";
  const darkLossBg = "#450a0a";
  const darkLossText = "#f87171";

  it("achieves WCAG AA compliance (contrast >= 4.5:1) in light mode", () => {
    const ratio = contrastRatio(lightLossText, lightLossBg);
    expect(ratio).toBeGreaterThanOrEqual(4.5);
    expect(ratio).toBeGreaterThan(5.5);
  });

  it("achieves WCAG AA compliance (contrast >= 4.5:1) in dark mode", () => {
    const ratio = contrastRatio(darkLossText, darkLossBg);
    expect(ratio).toBeGreaterThanOrEqual(4.5);
    expect(ratio).toBeGreaterThan(4.7);
  });

  it("verifies GameCard RESULT_STYLE maps loss to the theme loss token", () => {
    const cardPath = path.resolve(import.meta.dirname, "../../components/game-card.tsx");
    const content = fs.readFileSync(cardPath, "utf-8");
    expect(content).toContain("bg-loss/15 text-loss");
    expect(content).toContain("bg-win/15 text-win");
  });

  it("verifies CompactGameRow maps loss text to the theme loss token", () => {
    const rowPath = path.resolve(
      import.meta.dirname,
      "../../components/compact-game-row.tsx",
    );
    const content = fs.readFileSync(rowPath, "utf-8");
    expect(content).toContain('loss: "text-loss"');
    expect(content).toContain('win: "text-win"');
  });

  it("verifies resultLetter logic in GameCard maps lower score to 'L' loss kind", () => {
    const cardPath = path.resolve(import.meta.dirname, "../../components/game-card.tsx");
    const content = fs.readFileSync(cardPath, "utf-8");
    expect(content).toContain('if (teamScore < opponentScore) return { letter: "L", kind: "loss" }');
    expect(content).toContain('if (teamScore > opponentScore) return { letter: "W", kind: "win" }');
    expect(content).toContain('return { letter: "T", kind: "tie" }');
  });
});

// -----------------------------------------------------------------------------
// FEATURE 4: Admin Header Nav to /
// -----------------------------------------------------------------------------
describe("Tier 1 Feature 4 — Admin Header Nav to /", () => {
  const layoutPath = path.resolve(
    import.meta.dirname,
    "../../app/admin/(protected)/layout.tsx",
  );

  // Admin overhaul (Q. 6): the logo now links to /admin (which redirects to Games);
  // a separate "View public site" link in the nav goes to the public home page.
  it("verifies admin protected layout wraps Logo inside Link to /admin", () => {
    const content = fs.readFileSync(layoutPath, "utf-8");
    expect(content).toMatch(/<Link[\s\S]*?href=["']\/admin["'][\s\S]*?<Logo/);
  });

  it("verifies the admin home link provides clear aria-label for accessibility", () => {
    const content = fs.readFileSync(layoutPath, "utf-8");
    expect(content).toContain('aria-label="Admin home"');
  });

  it("includes the Marauder header styling in admin layout", () => {
    const content = fs.readFileSync(layoutPath, "utf-8");
    expect(content).toContain("border-b-2 border-maroon bg-navy");
  });

  it("links to all required administrative routes in admin layout", () => {
    const content = fs.readFileSync(layoutPath, "utf-8");
    expect(content).toContain('href: "/admin/games"');
    expect(content).toContain('href: "/admin/rosters"');
    expect(content).toContain('href: "/admin/sync"');
    expect(content).toContain('href: "/admin/backfill-review"');
    expect(content).toContain('label: "Match names"');
  });

  it("rejects unauthenticated requests before rendering header", async () => {
    const { isValidSessionValue } = await import("@/lib/auth/admin-session");
    expect(isValidSessionValue(undefined)).toBe(false);
    expect(isValidSessionValue("invalid-cookie-token")).toBe(false);
  });
});

// -----------------------------------------------------------------------------
// FEATURE 5: Sports Photo Headers
// -----------------------------------------------------------------------------
describe("Tier 1 Feature 5 — Sports Photo Headers", () => {
  const projectRoot = path.resolve(import.meta.dirname, "../..");

  it("verifies Boys Soccer header background photo exists in public/images/teams/", () => {
    const imgPath = path.join(
      projectRoot,
      "public/images/teams/soccer-boys-header.webp",
    );
    expect(fs.existsSync(imgPath)).toBe(true);
    expect(fs.statSync(imgPath).size).toBeGreaterThan(500000);
  });

  it("verifies Girls Soccer header background photo exists in public/images/teams/", () => {
    const imgPath = path.join(
      projectRoot,
      "public/images/teams/soccer-girls-header.webp",
    );
    expect(fs.existsSync(imgPath)).toBe(true);
    expect(fs.statSync(imgPath).size).toBeGreaterThan(500000);
  });

  it("verifies Boys Track & Field header background photo exists in public/images/teams/", () => {
    const imgPath = path.join(
      projectRoot,
      "public/images/teams/track-boys-header.webp",
    );
    expect(fs.existsSync(imgPath)).toBe(true);
    expect(fs.statSync(imgPath).size).toBeGreaterThan(500000);
  });

  it("verifies Girls Track & Field header background photo exists in public/images/teams/", () => {
    const imgPath = path.join(
      projectRoot,
      "public/images/teams/track-girls-header.webp",
    );
    expect(fs.existsSync(imgPath)).toBe(true);
    expect(fs.statSync(imgPath).size).toBeGreaterThan(500000);
  });

  it("verifies fallback placeholder image exists for unmapped sports", () => {
    const placeholderPath = path.join(
      projectRoot,
      "public/images/team-banner-placeholder.svg",
    );
    expect(fs.existsSync(placeholderPath)).toBe(true);
    const content = fs.readFileSync(placeholderPath, "utf-8");
    expect(content).toContain("<svg");
  });
});
