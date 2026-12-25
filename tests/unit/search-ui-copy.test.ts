import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(__dirname, "../..");
const read = (p: string) => fs.readFileSync(path.join(root, p), "utf-8");

function sourceFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of fs.readdirSync(path.join(root, dir), { withFileTypes: true })) {
    const rel = `${dir}/${entry.name}`;
    if (entry.isDirectory()) out.push(...sourceFiles(rel));
    else if (/\.(ts|tsx)$/.test(entry.name)) out.push(rel);
  }
  return out;
}

describe("search page copy and controls", () => {
  it("has no invented athlete names in shipped search code or prompts", () => {
    const files = [...sourceFiles("lib/ai-search"), ...sourceFiles("app/(public)/search"), ...sourceFiles("components"), "lib/stats/definitions.ts"];
    for (const f of files) {
      const text = read(f);
      expect(text, f).not.toMatch(/Ryo Tanaka|Jack Moriarty|Name two athletes|Ana Alpha|Riley Nakamura/);
    }
  });

  it("asks 'Who do you want to compare?' with no example sentence", () => {
    for (const f of ["lib/ai-search/answers.ts", "lib/ai-search/judgment.ts"]) {
      const text = read(f);
      expect(text).toContain('t("Who do you want to compare?")');
      expect(text).not.toContain("one athlete who plays two sports");
    }
  });

  it("shows exactly the two start-screen suggestions", () => {
    const page = read("app/(public)/search/page.tsx");
    expect(page).toContain('const START_SUGGESTIONS = ["Boys soccer record", "Who had the fastest 55m dash last year?"];');
  });

  it("keeps the magnifier button in the header and an up-arrow 'Ask' button on the search page", () => {
    const header = read("components/header-search.tsx");
    expect(header).toContain('aria-label="Search"');
    expect(header).not.toMatch(/>\s*Ask\s*</);
    const chat = read("app/(public)/search/search-chat.tsx");
    // an up-arrow icon button with an accessible name, no visible text
    expect(chat).toContain('<button type="submit" aria-label="Ask"');
    expect(chat).toContain("<ArrowUp");
  });

  it("uses one shared placeholder banner for the search start screen and athlete pages", () => {
    expect(read("app/(public)/search/search-chat.tsx")).toContain("DEFAULT_BANNER_IMAGE");
    expect(read("app/(public)/athlete/[athleteId]/page.tsx")).toContain("DEFAULT_BANNER_IMAGE");
    expect(read("app/(public)/athlete/[athleteId]/career/page.tsx")).toContain("DEFAULT_BANNER_IMAGE");
    expect(read("lib/ui/banner.ts")).toContain("/images/team-banner-placeholder.svg");
  });

  it("autocomplete marks players with a user icon, games with the sport icon, and composer suggestions run questions in chat", () => {
    const hook = read("components/use-autocomplete.ts");
    for (const label of ["Team", "Question"]) expect(hook).toContain(label);
    const icon = read("components/suggestion-icon.tsx");
    expect(icon).toContain("<User ");
    expect(icon).toContain("SportIconBadge");
    const chat = read("app/(public)/search/search-chat.tsx");
    expect(chat).toContain('m.kind === "question"');
    expect(chat).toContain("void ask(m.label)");
  });
});
