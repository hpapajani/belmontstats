/**
 * Turns the About page's markdown text into "blocks" the page can draw. Pure functions (no React),
 * so they are easy to test. The rules come from the design review (design_plans/SITE_CONTENT_EDITORS_PLAN.md):
 *
 *  - A markdown TABLE becomes rows of CARDS: every cell, header row included, is one card.
 *    A 3-column header-only table is "3x1": 3 cards in 1 row.
 *  - Inside a cell, **bold text at the start** is the card's title; the rest is its body text.
 *  - A short row (fewer cells than the header, or an empty cell) never makes a blank card:
 *    only the filled cells are drawn, sharing the row's width equally. The editor gets a warning.
 *  - Any other text (headings, paragraphs, lists) is gathered into one PANEL per run of text between
 *    tables. A line that contains only "---" starts a new panel.
 *
 * Python analogy: `parse_about(text) -> (blocks, warnings)` where blocks is a list of
 * {"type": "panel", "markdown": str} or {"type": "cards", "rows": [[card, ...], ...]}.
 */

export interface Card {
  /** Inline markdown for the title (for example "**Scraper syncs**" without the stars), or null. */
  title: string | null;
  /** Inline markdown for the body text. May be empty when the cell is only a title. */
  body: string;
}

export type AboutBlock =
  | { type: "panel"; markdown: string }
  | { type: "cards"; rows: Card[][] };

export interface AboutParse {
  blocks: AboutBlock[];
  /** Plain-language problems for the editor to show. The public page ignores these. */
  warnings: string[];
}

/** Splits one table line into its cells. `\|` is a literal pipe inside a cell. */
export function splitTableRow(line: string): string[] {
  let text = line.trim();
  if (text.startsWith("|")) text = text.slice(1);
  if (text.endsWith("|") && !text.endsWith("\\|")) text = text.slice(0, -1);
  const cells: string[] = [];
  let current = "";
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;
    if (ch === "\\" && text[i + 1] === "|") {
      current += "|";
      i++;
    } else if (ch === "|") {
      cells.push(current.trim());
      current = "";
    } else {
      current += ch;
    }
  }
  cells.push(current.trim());
  return cells;
}

/** True for the "|---|:--:|---|" line under a table's header row. */
function isSeparatorRow(line: string): boolean {
  const t = line.trim();
  if (!t.includes("-") || !t.includes("|")) return false;
  return splitTableRow(t).every((cell) => /^:?-{1,}:?$/.test(cell));
}

function isTableLine(line: string): boolean {
  return line.trim().startsWith("|");
}

/** "**Title** body text" -> { title: "Title", body: "body text" }. No leading bold: all body. */
export function cellToCard(cell: string): Card {
  const match = /^\*\*(.+?)\*\*\s*(.*)$/s.exec(cell.trim());
  if (match) return { title: match[1]!.trim(), body: match[2]!.trim() };
  return { title: null, body: cell.trim() };
}

export function parseAbout(source: string): AboutParse {
  const lines = source.replace(/\r\n?/g, "\n").split("\n");
  const blocks: AboutBlock[] = [];
  const warnings: string[] = [];
  let textLines: string[] = [];
  let inFence = false;
  let tableNumber = 0;

  /** Closes the current run of text: it becomes a panel unless it is only blank lines. */
  const flushText = () => {
    const markdown = textLines.join("\n").trim();
    if (markdown) blocks.push({ type: "panel", markdown });
    textLines = [];
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;

    // A fenced code block (```): copy it through untouched so a "|" or "---" inside it means nothing.
    if (/^\s*```/.test(line)) inFence = !inFence;
    if (inFence || /^\s*```/.test(line)) {
      textLines.push(line);
      continue;
    }

    // "---" alone on a line: start a new panel.
    if (/^\s*-{3,}\s*$/.test(line)) {
      flushText();
      continue;
    }

    // A table starts with a "|" line followed by a separator row.
    const next = lines[i + 1];
    if (isTableLine(line) && next !== undefined && isSeparatorRow(next)) {
      flushText();
      tableNumber++;
      const header = splitTableRow(line);
      const rawRows: string[][] = [header];
      i += 1; // skip the separator row
      while (i + 1 < lines.length && isTableLine(lines[i + 1]!)) {
        i++;
        rawRows.push(splitTableRow(lines[i]!));
      }
      const label = (row: number) => `${tableNumber > 1 || blocks.some((b) => b.type === "cards") ? `Table ${tableNumber}, row` : "Row"} ${row}`;
      const rows: Card[][] = [];
      rawRows.forEach((cells, index) => {
        const rowNumber = index + 1; // the header row counts as row 1
        if (cells.length < header.length) {
          warnings.push(`${label(rowNumber)} has ${cells.length} cell${cells.length === 1 ? "" : "s"} but the header has ${header.length}. Only the filled cells are shown.`);
        } else if (cells.length > header.length) {
          warnings.push(`${label(rowNumber)} has ${cells.length} cells but the header has ${header.length}. The extra cells are ignored.`);
        }
        const used = cells.slice(0, header.length);
        const filled = used.filter((c) => c !== "");
        if (filled.length < used.length && cells.length >= header.length) {
          warnings.push(`${label(rowNumber)} has an empty cell. It is skipped.`);
        }
        if (filled.length > 0) rows.push(filled.map(cellToCard));
      });
      if (rows.length > 0) blocks.push({ type: "cards", rows });
      continue;
    }

    textLines.push(line);
  }
  flushText();
  return { blocks, warnings };
}
