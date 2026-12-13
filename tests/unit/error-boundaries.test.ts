import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

describe("Root error boundary (app/error.tsx)", () => {
  const source = fs.readFileSync(
    path.resolve(import.meta.dirname, "../../app/error.tsx"),
    "utf-8",
  );
  const normalized = source.replace(/\s+/g, " ");

  it("contains 'use client' directive", () => {
    expect(source).toMatch(/^["']use client["']/);
  });

  it("shows friendly connection / retry notice", () => {
    expect(normalized).toContain("try again in a few moments");
    expect(normalized).toContain("We're having trouble connecting to the database");
  });

  it("wires retry action to reset callback", () => {
    expect(source).toMatch(/onClick=\{reset\}/);
  });

  it("provides navigation link to return home", () => {
    expect(source).toContain('href="/"');
    expect(normalized).toContain("Return Home");
  });
});

describe("Admin error boundary (app/admin/(protected)/error.tsx, renders inside the layout so the nav stays)", () => {
  const source = fs.readFileSync(
    path.resolve(import.meta.dirname, "../../app/admin/(protected)/error.tsx"),
    "utf-8",
  );
  const normalized = source.replace(/\s+/g, " ");

  it("contains 'use client' directive", () => {
    expect(source).toMatch(/^["']use client["']/);
  });

  it("shows admin database notice and reassurance", () => {
    expect(normalized).toContain("Database Connection Issue");
    expect(normalized).toContain("Please wait a moment and try again");
  });

  it("wires retry action to reset callback", () => {
    expect(source).toMatch(/onClick=\{reset\}/);
  });

  it("shows a Retry button and a short reference code", () => {
    expect(normalized).toContain("Retry");
    expect(normalized).toContain("Reference code");
    expect(normalized).toContain("error.digest");
  });

  it("provides link to admin games page", () => {
    expect(source).toContain('href="/admin/games"');
    expect(normalized).toContain("Admin Games");
  });
});

describe("Entry error boundary (app/entry/[gameId]/error.tsx)", () => {
  const source = fs.readFileSync(
    path.resolve(import.meta.dirname, "../../app/entry/[gameId]/error.tsx"),
    "utf-8",
  );
  const normalized = source.replace(/\s+/g, " ");

  it("contains 'use client' directive", () => {
    expect(source).toMatch(/^["']use client["']/);
  });

  it("reassures volunteers that entries are safe", () => {
    expect(normalized).toContain("Your entries are safe");
    expect(normalized).toContain("try again");
  });

  it("wires retry action to reset callback", () => {
    expect(source).toMatch(/onClick=\{reset\}/);
  });
});
