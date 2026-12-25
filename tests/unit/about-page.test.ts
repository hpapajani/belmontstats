import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { AboutBody } from "@/lib/markdown/about-page";

/** Draws the About body to an HTML string, the way the server does for visitors. */
const render = (body: string) => renderToStaticMarkup(createElement(AboutBody, { body }));

describe("AboutBody (what visitors see)", () => {
  it("never runs raw HTML: a typed <script> or <img> is not in the output as a tag", () => {
    const html = render("Hello <script>alert(1)</script> <img src=x onerror=alert(1)>");
    expect(html).not.toContain("<script");
    expect(html).not.toContain("<img");
  });

  it("draws one card per filled cell with the bold title as a heading", () => {
    const html = render("| **Crew** Tracks games | **Syncs** Pulls scores |\n|---|---|");
    expect(html.match(/<h2/g)).toHaveLength(2);
    expect(html).toContain("Tracks games");
    expect(html).toContain("--n:2");
  });

  it("turns a markdown image into nothing (photos only go through the photo editors)", () => {
    expect(render("![pic](https://example.com/a.png)")).not.toContain("<img");
  });
});
