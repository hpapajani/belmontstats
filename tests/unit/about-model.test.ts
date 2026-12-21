import { describe, expect, it } from "vitest";
import { parseAbout, splitTableRow, cellToCard } from "@/lib/markdown/about-model";

describe("About page markdown rules", () => {
  it("a header-only 3-column table is '3x1': 3 cards in 1 row", () => {
    const { blocks, warnings } = parseAbout("| **A** one | **B** two | **C** three |\n|---|---|---|");
    expect(warnings).toEqual([]);
    expect(blocks).toHaveLength(1);
    const b = blocks[0]!;
    expect(b.type === "cards" && b.rows).toHaveLength(1);
    expect(b.type === "cards" && b.rows[0]).toEqual([
      { title: "A", body: "one" },
      { title: "B", body: "two" },
      { title: "C", body: "three" },
    ]);
  });

  it("every cell is a card, header row included: a second row of cells adds a second row of cards", () => {
    const { blocks } = parseAbout("| a | b |\n|---|---|\n| c | d |");
    const b = blocks[0]!;
    expect(b.type === "cards" && b.rows.map((r) => r.length)).toEqual([2, 2]);
  });

  it("a short row shows only its filled cells (no blank cards) and warns", () => {
    const { blocks, warnings } = parseAbout("| a | b | c |\n|---|---|---|\n| x | y |");
    const b = blocks[0]!;
    expect(b.type === "cards" && b.rows.map((r) => r.length)).toEqual([3, 2]);
    expect(warnings).toEqual(["Row 2 has 2 cells but the header has 3. Only the filled cells are shown."]);
  });

  it("an empty cell is skipped with a warning; extra cells are ignored with a warning", () => {
    const { blocks, warnings } = parseAbout("| a | b |\n|---|---|\n| x | |\n| 1 | 2 | 3 |");
    const b = blocks[0]!;
    expect(b.type === "cards" && b.rows.map((r) => r.length)).toEqual([2, 1, 2]);
    expect(warnings.some((w) => w.includes("Row 2 has an empty cell"))).toBe(true);
    expect(warnings.some((w) => w.includes("Row 3 has 3 cells but the header has 2"))).toBe(true);
  });

  it("text between tables is one panel each, and '---' starts a new panel", () => {
    const { blocks } = parseAbout(
      "Intro line\n\n## Heading\nmore\n\n| a |\n|---|\n\nAfter one\n\n---\n\nAfter two\nstill two",
    );
    expect(blocks.map((b) => b.type)).toEqual(["panel", "cards", "panel", "panel"]);
    expect(blocks[0]).toEqual({ type: "panel", markdown: "Intro line\n\n## Heading\nmore" });
    expect(blocks[2]).toEqual({ type: "panel", markdown: "After one" });
    expect(blocks[3]).toEqual({ type: "panel", markdown: "After two\nstill two" });
  });

  it("'---' right under a line of text still splits (it is not turned into a heading)", () => {
    const { blocks } = parseAbout("one\n---\ntwo");
    expect(blocks.map((b) => b.type === "panel" && b.markdown)).toEqual(["one", "two"]);
  });

  it("names the table in warnings when there is more than one", () => {
    const { warnings } = parseAbout("| a |\n|---|\n\ntext\n\n| a | b |\n|---|---|\n| x |");
    expect(warnings).toEqual(["Table 2, row 2 has 1 cell but the header has 2. Only the filled cells are shown."]);
  });

  it("ignores pipes and dashes inside a code fence", () => {
    const { blocks } = parseAbout("```\n| a |\n|---|\n---\n```");
    expect(blocks).toHaveLength(1);
    expect(blocks[0]!.type).toBe("panel");
  });

  it("an empty page has no blocks", () => {
    expect(parseAbout("  \n\n").blocks).toEqual([]);
  });

  it("helpers: escaped pipes, titles", () => {
    expect(splitTableRow("| a \\| b | c |")).toEqual(["a | b", "c"]);
    expect(cellToCard("plain text")).toEqual({ title: null, body: "plain text" });
    expect(cellToCard("**Only title**")).toEqual({ title: "Only title", body: "" });
  });
});
