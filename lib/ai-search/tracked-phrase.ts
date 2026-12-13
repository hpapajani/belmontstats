/**
 * Legal audit T1.20/T1.21 (finding F10): every AI answer must make clear
 * its numbers come only from games recorded on Belmont Stats, not a
 * student's complete record.
 *
 * The AI's instructions already ask for this wording, but AI models don't
 * follow instructions 100% of the time. This is the safety net: after the
 * AI replies, code checks for the phrase and adds it if it's missing.
 */

/** The instruction line added to both AI prompts (gemini-answer.ts and judgment.ts). */
export const TRACKED_PHRASE_RULE =
  "Every answer must say the numbers are from stats tracked on Belmont Stats, for example 'In stats tracked, ...'. Never say or imply a total is complete.";

/** Either phrase counts. Case-insensitive, like Python's re.IGNORECASE. */
const TRACKED_PHRASE = /stats tracked|games recorded/i;

/**
 * Returns `text` unchanged if it already says "stats tracked" or "games
 * recorded"; otherwise puts "In stats tracked: " in front.
 *
 *   ensureTrackedPhrase("Ana leads with 9 goals.")
 *     -> "In stats tracked: Ana leads with 9 goals."
 *   ensureTrackedPhrase("In stats tracked, Ana leads.")  -> unchanged
 */
export function ensureTrackedPhrase(text: string): string {
  if (TRACKED_PHRASE.test(text)) return text;
  return `In stats tracked: ${text}`;
}
