import { formatWhen } from "@/lib/admin/format";
import type { CodeState } from "./types";

/**
 * Crew-code badge with four honest states (plan Q. 15). It always says the state in WORDS
 * (never color alone), and shows nothing for games that never use a crew code.
 *   none          -> "No code issued"
 *   issued        -> "Code issued Today 2:10 PM"
 *   revoked       -> "Revoked"
 *   not_applicable-> (nothing)
 */
export function PinStatusBadge({ state, issuedAt }: { state: CodeState; issuedAt: string | null }) {
  if (state === "not_applicable") return null;
  const text =
    state === "revoked"
      ? "Revoked"
      : state === "issued"
        ? `Code issued ${formatWhen(issuedAt ? new Date(issuedAt) : null)}`
        : "No code issued";
  return <span className="t-label whitespace-nowrap">{text}</span>;
}
