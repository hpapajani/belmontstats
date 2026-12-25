import { User } from "lucide-react";
import { SportIconBadge } from "@/components/sport-icon-badge";
import type { Gender, SportName } from "@/config/school.config";
import type { AutocompleteSuggestion } from "@/lib/ai-search/types";

/** Right-hand marker in autocomplete rows: a user icon for players, the sport icon for games and teams. */
export function SuggestionIcon({ match }: { match: AutocompleteSuggestion }) {
  if (match.kind === "athlete") {
    return <User size={18} aria-hidden="true" className="shrink-0 text-muted" />;
  }
  if ((match.kind === "game" || match.kind === "team") && match.sport && match.gender) {
    return <SportIconBadge sport={match.sport as SportName} gender={match.gender as Gender} size="sm" />;
  }
  return null;
}
