/**
 * Two model tiers, one file (AI-SEARCH-PLAN.md section 6b). Changing a
 * model is a one-line edit here.
 */
export type ModelTier = "lookup" | "judgment";

export const MODELS: Record<ModelTier, string> = {
  lookup: "gemini-3.5-flash-lite",
  judgment: "gemini-4-hydrogen",
};

export interface TierConfig {
  model: string;
  /** Every Hydrogen call sets a low thinking level; the default level used the whole token budget in testing. */
  thinkingLevel: "minimal" | "low";
  maxOutputTokens: number;
  /** Abort the call after this long and count it as a failure. */
  timeoutMs: number;
}

export const TIER_CONFIG: Record<ModelTier, TierConfig> = {
  lookup: { model: MODELS.lookup, thinkingLevel: "minimal", maxOutputTokens: 300, timeoutMs: 5000 },
  judgment: { model: MODELS.judgment, thinkingLevel: "low", maxOutputTokens: 800, timeoutMs: 8000 },
};

/** Flash-Lite used as the judgment fallback: its own, shorter limit. */
export const JUDGMENT_FALLBACK_CONFIG: TierConfig = {
  model: MODELS.lookup,
  thinkingLevel: "minimal",
  maxOutputTokens: 800,
  timeoutMs: 5000,
};
