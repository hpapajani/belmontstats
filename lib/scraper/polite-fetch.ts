/**
 * "Polite" web fetching for the scrapers (legal audit T1.9 + T1.10, finding F7).
 *
 * Two jobs:
 *
 *  1. Identify ourselves honestly. Every web request carries a "User-Agent"
 *     header, a name tag for the program making the request. The scrapers used
 *     to claim they were Chrome on Windows. Now they say "BelmontStatsBot".
 *
 *  2. Obey robots.txt. Almost every site publishes a plain-text file at
 *     `/robots.txt` that lists which paths automated programs ("bots") may NOT
 *     visit. Before fetching a URL, `politeFetch` reads that file and refuses
 *     (throws `RobotsDisallowedError`) if our bot is not allowed there.
 *
 * Python analogy: this is like the standard library's `urllib.robotparser`,
 * plus a wrapper `def polite_get(url)` that checks it before every request.
 */

/** Our bot's name. robots.txt files can address us by this exact name. */
export const BOT_NAME = "BelmontStatsBot";
const BOT_VERSION = "1.0";

/**
 * The full User-Agent text. If `SCRAPER_CONTACT` is set (an email or a web
 * address), it is appended so a site owner can reach us. It is optional and
 * lives in an environment variable on purpose: that keeps personal contact
 * details out of the source code. Example result:
 *   BelmontStatsBot/1.0 (contact: you@example.com)
 */
export function getUserAgent(): string {
  const contact = process.env.SCRAPER_CONTACT?.trim();
  return contact
    ? `${BOT_NAME}/${BOT_VERSION} (contact: ${contact})`
    : `${BOT_NAME}/${BOT_VERSION}`;
}

/** Thrown when robots.txt says our bot must not fetch a URL. */
export class RobotsDisallowedError extends Error {
  constructor(url: string) {
    super(
      `robots.txt disallows ${BOT_NAME} from fetching ${url}. The scraper will not fetch it.`,
    );
    this.name = "RobotsDisallowedError";
  }
}

// ---------------------------------------------------------------------------
// robots.txt parsing (follows the rules in RFC 9309, the robots.txt standard)
// ---------------------------------------------------------------------------

/** One "Allow:" or "Disallow:" line. */
export interface RobotsRule {
  allow: boolean;
  pattern: string;
}

/** All the rules that apply to one bot name (or to "*", meaning everybody). */
export interface RobotsGroup {
  agents: string[]; // lowercase names, e.g. ["googlebot", "bingbot"]
  rules: RobotsRule[];
}

/** Turns the text of a robots.txt file into a list of groups. */
export function parseRobotsTxt(text: string): RobotsGroup[] {
  const groups: RobotsGroup[] = [];
  let current: RobotsGroup | null = null;
  // True while we are still reading the "User-agent:" lines at the top of a
  // group. The first Allow/Disallow line closes that run.
  let readingAgents = false;

  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.replace(/#.*$/, "").trim(); // drop comments
    const colon = line.indexOf(":");
    if (colon === -1) {
      continue;
    }
    const field = line.slice(0, colon).trim().toLowerCase();
    const value = line.slice(colon + 1).trim();

    if (field === "user-agent") {
      if (!current || !readingAgents) {
        current = { agents: [], rules: [] };
        groups.push(current);
      }
      current.agents.push(value.toLowerCase());
      readingAgents = true;
    } else if (field === "allow" || field === "disallow") {
      readingAgents = false;
      if (current) {
        current.rules.push({ allow: field === "allow", pattern: value });
      }
    }
    // Other lines (Sitemap:, Crawl-delay:, ...) don't affect what is allowed.
  }
  return groups;
}

/** Picks the group that applies to us: our own name if listed, else "*", else none. */
function pickGroup(groups: RobotsGroup[]): RobotsGroup | null {
  const own = BOT_NAME.toLowerCase();
  const ours = groups.filter((g) => g.agents.includes(own));
  const pool =
    ours.length > 0 ? ours : groups.filter((g) => g.agents.includes("*"));
  if (pool.length === 0) {
    return null;
  }
  // If the same name appears in several groups, the standard says to merge them.
  return { agents: pool[0]!.agents, rules: pool.flatMap((g) => g.rules) };
}

/**
 * Does one robots.txt pattern match a URL path? Patterns match from the start
 * of the path ("/api/" matches "/api/v1/x"), `*` means "any characters", and a
 * trailing `$` means "the path must end right here".
 */
function patternMatches(pattern: string, pathAndQuery: string): boolean {
  let regexText = "";
  for (const char of pattern) {
    if (char === "*") {
      regexText += ".*";
    } else if (char === "$") {
      regexText += "$";
    } else {
      regexText += char.replace(/[.+?^{}()|[\]\\]/g, "\\$&"); // escape regex symbols
    }
  }
  return new RegExp(`^${regexText}`).test(pathAndQuery);
}

/**
 * Is our bot allowed to fetch this path? The longest matching pattern wins;
 * if an Allow and a Disallow are equally long, Allow wins. No matching rule
 * means "allowed".
 */
export function isPathAllowed(
  groups: RobotsGroup[],
  pathAndQuery: string,
): boolean {
  const group = pickGroup(groups);
  if (!group) {
    return true;
  }
  let best: RobotsRule | null = null;
  for (const rule of group.rules) {
    if (rule.pattern === "") {
      continue; // "Disallow:" with nothing after it means "nothing is disallowed"
    }
    if (!patternMatches(rule.pattern, pathAndQuery)) {
      continue;
    }
    if (
      !best ||
      rule.pattern.length > best.pattern.length ||
      (rule.pattern.length === best.pattern.length && rule.allow)
    ) {
      best = rule;
    }
  }
  return best ? best.allow : true;
}

// ---------------------------------------------------------------------------
// Fetching with the robots.txt check
// ---------------------------------------------------------------------------

/** A cached robots.txt answer. `null` groups means "robots.txt is unreachable: assume everything is disallowed". */
interface CachedRobots {
  groups: RobotsGroup[] | null;
  fetchedAt: number;
}

const ROBOTS_TTL_MS = 60 * 60 * 1000; // re-read each site's robots.txt at most once an hour
// A Python dict: {"https://site.com": CachedRobots}. Lives as long as the server process.
const robotsCache = new Map<string, CachedRobots>();

/** Clears the cache. Only the unit tests need this. */
export function resetRobotsCache(): void {
  robotsCache.clear();
}

async function loadRobots(origin: string): Promise<RobotsGroup[] | null> {
  const cached = robotsCache.get(origin);
  if (cached && Date.now() - cached.fetchedAt < ROBOTS_TTL_MS) {
    return cached.groups;
  }

  let groups: RobotsGroup[] | null;
  try {
    const response = await fetch(`${origin}/robots.txt`, {
      headers: { "User-Agent": getUserAgent() },
    });
    if (response.ok) {
      groups = parseRobotsTxt(await response.text());
    } else if (response.status === 404 || response.status === 410) {
      groups = []; // no robots.txt file at all: the site sets no rules
    } else {
      // 403, 5xx, ...: we cannot tell what the rules are (or the site is
      // blocking us). Be cautious and fetch nothing rather than guess.
      groups = null;
    }
  } catch {
    groups = null; // network failure: same cautious choice
  }

  robotsCache.set(origin, { groups, fetchedAt: Date.now() });
  return groups;
}

/**
 * Like the built-in `fetch`, but: sends our honest User-Agent, and first
 * checks the site's robots.txt. Throws `RobotsDisallowedError` if the URL is
 * off-limits (or if robots.txt could not be read at all).
 */
export async function politeFetch(
  url: string,
  init: RequestInit = {},
): Promise<Response> {
  const parsed = new URL(url);
  const groups = await loadRobots(parsed.origin);
  if (groups === null || !isPathAllowed(groups, parsed.pathname + parsed.search)) {
    throw new RobotsDisallowedError(url);
  }
  return fetch(url, {
    ...init,
    headers: { ...(init.headers as Record<string, string>), "User-Agent": getUserAgent() },
  });
}
