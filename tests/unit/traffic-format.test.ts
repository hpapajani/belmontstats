import { describe, expect, it } from "vitest";
import { describePath } from "@/lib/db/traffic-format";

describe("describePath", () => {
  it("turns raw paths into plain page names", () => {
    expect(describePath("/")).toBe("Home page");
    expect(describePath("/box-score/abc")).toBe("Box score");
    expect(describePath("/team/abc")).toBe("Team page");
    expect(describePath("/search?q=x")).toBe("Search");
    expect(describePath("/something-else")).toBe("/something-else");
  });
});
