import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { schoolConfig } from "@/config/school.config";

/**
 * WCAG 2.1 relative luminance calculation
 * https://www.w3.org/TR/WCAG21/#dfn-relative-luminance
 */
function sRGBtoLinear(c: number): number {
  const s = c / 255;
  return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
}

function hexToRgb(hex: string): [number, number, number] {
  const cleanHex = hex.replace("#", "");
  const num = parseInt(cleanHex, 16);
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

function relativeLuminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex);
  return (
    0.2126 * sRGBtoLinear(r) +
    0.7152 * sRGBtoLinear(g) +
    0.0722 * sRGBtoLinear(b)
  );
}

function contrastRatio(hex1: string, hex2: string): number {
  const l1 = relativeLuminance(hex1);
  const l2 = relativeLuminance(hex2);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

describe("Theme & Brand Assets", () => {
  it("populates schoolConfig.heroImages with action photos in /images/hero/ and boys track header", () => {
    expect(schoolConfig.heroImages.length).toBeGreaterThanOrEqual(3);
    for (const img of schoolConfig.heroImages) {
      expect(img).toMatch(/^\/images\/(hero\/hero-\d+|teams\/track-boys-header)\.webp$/);
    }
    expect(schoolConfig.heroImages).toContain("/images/teams/track-boys-header.webp");
  });

  it("verifies Marauder brand colors in schoolConfig", () => {
    expect(schoolConfig.colors.primary.toUpperCase()).toBe("#0A1F44");
    expect(schoolConfig.colors.secondary.toUpperCase()).toBe("#6B0F1A");
  });

  describe("WCAG AA Contrast Compliance for Loss Badges", () => {
    it("satisfies WCAG AA contrast (>= 4.5:1) for light mode card loss badge (#b91c1c on #fef2f2)", () => {
      const ratio = contrastRatio("#b91c1c", "#fef2f2");
      expect(ratio).toBeGreaterThanOrEqual(4.5);
      expect(ratio).toBeCloseTo(5.91, 1);
    });

    it("satisfies WCAG AA contrast (>= 4.5:1) for light mode compact loss row (#b91c1c on #ffffff)", () => {
      const ratio = contrastRatio("#b91c1c", "#ffffff");
      expect(ratio).toBeGreaterThanOrEqual(4.5);
      expect(ratio).toBeCloseTo(6.47, 1);
    });

    it("satisfies WCAG AA contrast (>= 4.5:1) for dark mode card loss badge (#f87171 on #450a0a)", () => {
      const ratio = contrastRatio("#f87171", "#450a0a");
      expect(ratio).toBeGreaterThanOrEqual(4.5);
      expect(ratio).toBeCloseTo(5.84, 1);
    });

    it("satisfies WCAG AA contrast (>= 4.5:1) for dark mode compact loss row (#f87171 on #0f1d36)", () => {
      const ratio = contrastRatio("#f87171", "#0f1d36");
      expect(ratio).toBeGreaterThanOrEqual(4.5);
      expect(ratio).toBeCloseTo(6.08, 1);
    });
  });

  describe("WCAG AA Contrast Compliance for Win Badges", () => {
    it("satisfies WCAG AA contrast (>= 4.5:1) for light mode card win badge (#166534 on #f0fdf4)", () => {
      const ratio = contrastRatio("#166534", "#f0fdf4");
      expect(ratio).toBeGreaterThanOrEqual(4.5);
      expect(ratio).toBeCloseTo(6.81, 1);
    });

    it("satisfies WCAG AA contrast (>= 4.5:1) for light mode compact win row (#166534 on #ffffff)", () => {
      const ratio = contrastRatio("#166534", "#ffffff");
      expect(ratio).toBeGreaterThanOrEqual(4.5);
      expect(ratio).toBeCloseTo(7.13, 1);
    });

    it("satisfies WCAG AA contrast (>= 4.5:1) for dark mode card win badge (#4ade80 on #052e16)", () => {
      const ratio = contrastRatio("#4ade80", "#052e16");
      expect(ratio).toBeGreaterThanOrEqual(4.5);
      expect(ratio).toBeGreaterThan(8.0);
    });

    it("satisfies WCAG AA contrast (>= 4.5:1) for dark mode compact win row (#4ade80 on #0f1d36)", () => {
      const ratio = contrastRatio("#4ade80", "#0f1d36");
      expect(ratio).toBeGreaterThanOrEqual(4.5);
      expect(ratio).toBeGreaterThan(9.0);
    });
  });

  describe("Basketball Sport Configuration", () => {
    it("gives basketball its own stat shape (points, rebounds, ...), no longer the soccer one", async () => {
      const { statShapeBySport } = await import("@/config/school.config");
      expect(statShapeBySport.basketball).toBe("basketball");
    });

    it("configures boys and girls basketball in schoolConfig.sports under winter", () => {
      const boys = schoolConfig.sports.find(
        (s) => s.sport === "basketball" && s.gender === "boys",
      );
      const girls = schoolConfig.sports.find(
        (s) => s.sport === "basketball" && s.gender === "girls",
      );
      expect(boys).toBeDefined();
      expect(boys?.season).toBe("winter");
      expect(girls).toBeDefined();
      expect(girls?.season).toBe("winter");
    });

    it("defines Basketball sport label in labels.ts", async () => {
      const { formatSportLabel, formatSportName } = await import(
        "@/lib/game/labels"
      );
      expect(formatSportName("basketball")).toBe("Basketball");
      expect(formatSportLabel("basketball", "boys")).toBe("Boys Basketball");
      expect(formatSportLabel("basketball", "girls")).toBe("Girls Basketball");
    });
  });
});

/** Reads one theme block's custom properties out of globals.css. */
function readTokens(selector: ":root" | ".dark"): Record<string, string> {
  const css = fs.readFileSync(
    path.resolve(import.meta.dirname, "../../app/globals.css"),
    "utf-8",
  );
  const start = css.indexOf(`
${selector} {`);
  expect(start).toBeGreaterThan(-1);
  const block = css.slice(start, css.indexOf("}", start));
  const tokens: Record<string, string> = {};
  for (const m of block.matchAll(/--([a-z0-9-]+):\s*(#[0-9a-fA-F]{6})\s*;/g)) {
    tokens[m[1]!] = m[2]!;
  }
  return tokens;
}

/** Blends `fg` over `bg` at `alpha` (a tinted chip such as bg-win/15 over a panel). */
function blend(fg: string, bg: string, alpha: number): string {
  const [fr, fgc, fb] = hexToRgb(fg);
  const [br, bgc, bb] = hexToRgb(bg);
  const mix = (a: number, b: number) => Math.round(a * alpha + b * (1 - alpha));
  return (
    "#" +
    [mix(fr, br), mix(fgc, bgc), mix(fb, bb)]
      .map((v) => v.toString(16).padStart(2, "0"))
      .join("")
  );
}

describe("Design tokens: WCAG AA (4.5:1) in light and dark themes", () => {
  for (const [name, selector] of [
    ["light", ":root"],
    ["dark", ".dark"],
  ] as const) {
    describe(`${name} theme`, () => {
      const base = readTokens(":root");
      const t = { ...base, ...(selector === ".dark" ? readTokens(".dark") : {}) };
      const surfaces = ["bg", "panel", "raise"] as const;

      for (const surface of surfaces) {
        for (const fg of ["text", "muted", "link"] as const) {
          it(`${fg} on ${surface}`, () => {
            expect(contrastRatio(t[fg]!, t[surface]!)).toBeGreaterThanOrEqual(4.5);
          });
        }
      }

      for (const surface of ["panel", "raise"] as const) {
        it(`win and loss text on ${surface}`, () => {
          expect(contrastRatio(t.win!, t[surface]!)).toBeGreaterThanOrEqual(4.5);
          expect(contrastRatio(t.loss!, t[surface]!)).toBeGreaterThanOrEqual(4.5);
        });
        it(`win and loss text on their 15% chip over ${surface}`, () => {
          expect(
            contrastRatio(t.win!, blend(t.win!, t[surface]!, 0.15)),
          ).toBeGreaterThanOrEqual(4.5);
          expect(
            contrastRatio(t.loss!, blend(t.loss!, t[surface]!, 0.15)),
          ).toBeGreaterThanOrEqual(4.5);
        });
      }

      it("white and the pale team text on the team fill (stat tiles, leader chips, split scoreboard)", () => {
        expect(contrastRatio("#ffffff", t.team!)).toBeGreaterThanOrEqual(4.5);
        expect(contrastRatio(t["team-2"]!, t.team!)).toBeGreaterThanOrEqual(4.5);
      });

      it("white and the pale team text over the navy photo overlay", () => {
        expect(contrastRatio("#ffffff", "#28559b")).toBeGreaterThanOrEqual(4.5);
        expect(contrastRatio(t["team-2"]!, "#28559b")).toBeGreaterThanOrEqual(4.5);
      });
    });
  }

  it("dark theme links the pale team color on panels where text-maroon was used", () => {
    const t = { ...readTokens(":root"), ...readTokens(".dark") };
    expect(contrastRatio(t["team-2"]!, t.panel!)).toBeGreaterThanOrEqual(4.5);
  });
});

