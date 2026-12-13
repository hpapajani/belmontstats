// Tests for lib/scraper/polite-fetch.ts: the robots.txt parser and the
// "refuse to fetch a disallowed URL" wrapper. No real network is used: a fake
// robots.txt is fed in, and `fetch` is replaced with a stand-in.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  getUserAgent,
  isPathAllowed,
  parseRobotsTxt,
  politeFetch,
  resetRobotsCache,
  RobotsDisallowedError,
} from "@/lib/scraper/polite-fetch";

// A cut-down copy of what Athletic.net's real robots.txt looked like on 2026-12-06.
const FAKE_ROBOTS = `
# comment line
User-agent: Googlebot
Allow: /api/v1/meets/*/performances
Disallow: /api/

User-agent: *
Disallow: /api/
Disallow: /rankings
Disallow: /join?
Allow: /api/public$

User-agent: GPTBot
User-agent: ClaudeBot
Disallow: /

User-agent: BelmontStatsBot
Disallow: /private/
`;

describe("parseRobotsTxt + isPathAllowed", () => {
  it("applies the group named for our bot, not the * group", () => {
    const groups = parseRobotsTxt(FAKE_ROBOTS);
    // Our own group only blocks /private/, so /api/ is fine for us.
    expect(isPathAllowed(groups, "/api/v1/teams/1")).toBe(true);
    expect(isPathAllowed(groups, "/private/x")).toBe(false);
  });

  it("falls back to the * group when our bot is not named", () => {
    const withoutOurs = FAKE_ROBOTS.replace(
      /User-agent: BelmontStatsBot\nDisallow: \/private\/\n/,
      "",
    );
    const groups = parseRobotsTxt(withoutOurs);
    expect(isPathAllowed(groups, "/api/v1/teams/1")).toBe(false);
    expect(isPathAllowed(groups, "/rankings/top")).toBe(false);
    expect(isPathAllowed(groups, "/meets/123/results")).toBe(true);
  });

  it("lets the longest matching rule win, and honours * and $", () => {
    const groups = parseRobotsTxt(
      "User-agent: *\nDisallow: /api/\nAllow: /api/public$\nDisallow: /a/*/secret",
    );
    expect(isPathAllowed(groups, "/api/public")).toBe(true); // Allow is longer
    expect(isPathAllowed(groups, "/api/publicity")).toBe(false); // $ anchors the end
    expect(isPathAllowed(groups, "/a/x/secret")).toBe(false);
    expect(isPathAllowed(groups, "/a/x/open")).toBe(true);
  });

  it("treats an empty Disallow, or no robots groups at all, as 'everything allowed'", () => {
    expect(isPathAllowed(parseRobotsTxt("User-agent: *\nDisallow:"), "/x")).toBe(true);
    expect(isPathAllowed([], "/x")).toBe(true);
  });

  it("matches the query string too (Disallow: /join? )", () => {
    const groups = parseRobotsTxt("User-agent: *\nDisallow: /join?");
    expect(isPathAllowed(groups, "/join?next=/x")).toBe(false);
    expect(isPathAllowed(groups, "/join")).toBe(true);
  });
});

describe("politeFetch", () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    resetRobotsCache();
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    delete process.env.SCRAPER_CONTACT;
  });

  /** Fake network: robots.txt returns `robots`, every other URL returns "page". */
  function fakeSite(robots: string | number) {
    fetchMock.mockImplementation(async (url: string) => {
      if (url.endsWith("/robots.txt")) {
        return typeof robots === "number"
          ? new Response("", { status: robots })
          : new Response(robots, { status: 200 });
      }
      return new Response("page", { status: 200 });
    });
  }

  it("fetches an allowed URL with the honest user-agent", async () => {
    fakeSite("User-agent: *\nDisallow: /api/");
    const response = await politeFetch("https://example.com/meets/1/results");
    expect(await response.text()).toBe("page");
    const pageCall = fetchMock.mock.calls.find(([u]) => !String(u).endsWith("robots.txt"))!;
    expect((pageCall[1] as RequestInit).headers).toMatchObject({
      "User-Agent": expect.stringContaining("BelmontStatsBot/"),
    });
    expect(JSON.stringify(pageCall[1])).not.toContain("Chrome");
  });

  it("throws RobotsDisallowedError, and never requests the page, for a disallowed URL", async () => {
    fakeSite("User-agent: *\nDisallow: /api/");
    await expect(politeFetch("https://example.com/api/v1/x")).rejects.toBeInstanceOf(
      RobotsDisallowedError,
    );
    expect(fetchMock.mock.calls.map(([u]) => String(u))).toEqual([
      "https://example.com/robots.txt",
    ]);
  });

  it("reads robots.txt only once per site (cache)", async () => {
    fakeSite("User-agent: *\nDisallow:");
    await politeFetch("https://example.com/a");
    await politeFetch("https://example.com/b");
    const robotsCalls = fetchMock.mock.calls.filter(([u]) => String(u).endsWith("robots.txt"));
    expect(robotsCalls).toHaveLength(1);
  });

  it("allows everything when robots.txt does not exist (404)", async () => {
    fakeSite(404);
    const response = await politeFetch("https://example.com/anything");
    expect(response.ok).toBe(true);
  });

  it("fetches nothing when robots.txt cannot be read (403 / 500)", async () => {
    fakeSite(403);
    await expect(politeFetch("https://example.com/anything")).rejects.toBeInstanceOf(
      RobotsDisallowedError,
    );
  });

  it("adds SCRAPER_CONTACT to the user-agent only when it is set", () => {
    expect(getUserAgent()).toBe("BelmontStatsBot/1.0");
    process.env.SCRAPER_CONTACT = "owner@example.com";
    expect(getUserAgent()).toBe("BelmontStatsBot/1.0 (contact: owner@example.com)");
  });
});
