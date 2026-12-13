/**
 * Which search design is active.
 *
 *   "gemini" (default): every question goes to Gemini, which looks up data with
 *                       tools (lib/ai-search/tools.ts) and replies in Markdown.
 *   "router":           the earlier design. Plain code answers known question
 *                       shapes from the database, and Gemini is only a fallback.
 *
 * Set SEARCH_MODE=router in the environment to switch back. Nothing from the
 * router design is deleted, it is just not used while the mode is "gemini".
 */
export type SearchMode = "gemini" | "router";

export function getSearchMode(): SearchMode {
  return process.env.SEARCH_MODE?.trim().toLowerCase() === "router" ? "router" : "gemini";
}
