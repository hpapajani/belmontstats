import { db } from "@/lib/db/client";
import { searchFallthroughLog } from "@/schema";
import { normalize, type NameIndex } from "./name-index";
import { STAT_DEFS } from "@/lib/stats/definitions";

/** Words that are safe to keep in a logged question. Any other capitalized word is masked. */
const KNOWN_WORDS = new Set<string>([
  "who", "what", "when", "where", "which", "why", "how", "is", "are", "was", "were", "did", "do", "does", "will", "can", "the", "a", "an",
  "in", "on", "at", "of", "for", "to", "and", "or", "vs", "versus", "best", "better", "worst", "most", "top", "last", "next", "this", "that",
  "season", "game", "games", "team", "record", "roster", "score", "scores", "results", "win", "won", "lose", "lost", "beat", "play", "plays",
  "we", "us", "our", "they", "their", "he", "his", "she", "her", "i", "my", "me", "you", "it", "its", "with", "about", "than", "then",
  ...STAT_DEFS.flatMap((d) => d.aliases.flatMap((a) => a.split(" "))),
]);

const REGEX_SPECIAL = new Set([".", "*", "+", "?", "^", "$", "{", "}", "(", ")", "|", "[", "]", "\\"]);

/** Case-insensitive whole-word matcher for a literal string. */
function wordRegExp(value: string): RegExp {
  const escaped = [...value].map((ch) => (REGEX_SPECIAL.has(ch) ? `\\${ch}` : ch)).join("");
  return new RegExp(`\\b${escaped}\\b`, "gi");
}

/**
 * Replaces athlete, team and opponent names with placeholders and any other
 * unrecognized capitalized word with `[name]`. Returns null (store only the
 * shape) when masking is uncertain: very long text, digits that might be an id
 * or phone number, or an email-like token.
 */
export function maskQuestion(text: string, index: NameIndex): string | null {
  if (text.length > 200 || /@|\d{5,}/.test(text)) return null;
  const m = index.extract(text);
  let out = text;
  const swap = (value: string, placeholder: string) => {
    out = out.replace(wordRegExp(value), placeholder);
  };
  for (const a of m.athletes) {
    swap(a.name, "[athlete]");
    swap(a.last, "[athlete]");
  }
  for (const o of m.opponents) swap(o.name, "[opponent]");
  for (const tm of index.data.teams) {
    if (m.teams.some((x) => x.id === tm.id)) swap(tm.label, "[team]");
  }
  const masked = out.replace(/\[[a-z]+\]|[A-Za-z][A-Za-z'’-]*/g, (word) => {
    if (word.startsWith("[")) return word;
    const bare = normalize(word).trim();
    if (!bare || KNOWN_WORDS.has(bare)) return word;
    return /^[A-Z]/.test(word) ? "[name]" : word;
  });
  return masked.trim();
}

/** Written after the response is sent, never before. Failures are swallowed: logging must never break search. */
export async function logFallthrough(entry: { maskedText: string | null; shape: string; declined: boolean }): Promise<void> {
  try {
    await db.insert(searchFallthroughLog).values(entry);
  } catch {
    // the table may not exist yet in an environment that hasn't run db:push
  }
}
