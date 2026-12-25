import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

/**
 * T041 — SC-007: an uncaught error rendering a public page (most commonly
 * a DB connection failure) shows a friendly fallback, not a raw 500.
 *
 * `error.tsx` is Next.js's own error-boundary mechanism, and this
 * project's tsconfig sets `"jsx": "preserve"` (required so Next's own
 * build does the JSX transform) — Vitest's transform pipeline can't
 * import a .tsx file under that setting, and genuinely exercising an
 * error boundary requires a real running Next server anyway (that's
 * quickstart.md Scenario 8's manual verification, listed explicitly in
 * Human Review Gate 2). What's left worth guarding here with a fast,
 * dependency-free test: the fallback's actual copy stays user-safe and
 * present, wired to a reset action — checked against the source text
 * directly rather than importing/executing the component.
 */
describe("app/(public)/error.tsx source", () => {
  const source = fs.readFileSync(
    path.resolve(import.meta.dirname, "../../app/(public)/error.tsx"),
    "utf-8",
  );
  // Prettier may reflow JSX text across lines, so compare on collapsed
  // whitespace rather than an exact multi-line substring.
  const normalized = source.replace(/\s+/g, " ");

  it("shows the friendly retry message", () => {
    expect(normalized).toContain("try again shortly");
  });

  it("never renders the raw `error` prop's message", () => {
    expect(source).not.toMatch(/\{error\.message\}|\{error\}/);
  });

  it("wires a retry action to Next's reset callback", () => {
    expect(source).toMatch(/onClick=\{reset\}/);
  });
});
