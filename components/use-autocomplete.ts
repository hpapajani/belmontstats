"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { AutocompleteSuggestion } from "@/lib/ai-search/types";

/** Text marker for rows without an icon. Players and games show an icon instead (see SuggestionIcon). */
export const KIND_LABEL: Record<AutocompleteSuggestion["kind"], string> = {
  athlete: "",
  team: "Team",
  game: "",
  question: "Question",
};

const MIN_CHARS = 2;
const MAX_MATCHES = 8;
const DELAY_MS = 150;

/**
 * Debounced autocomplete against /api/search/autocomplete (players, teams, games
 * and common questions; no AI call). A late response never overwrites a newer one.
 */
export function useAutocomplete() {
  const [matches, setMatches] = useState<AutocompleteSuggestion[]>([]);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const requestId = useRef(0);

  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);

  const clear = useCallback(() => {
    requestId.current++;
    if (timer.current) clearTimeout(timer.current);
    setMatches([]);
  }, []);

  const lookup = useCallback((value: string) => {
    if (timer.current) clearTimeout(timer.current);
    const trimmed = value.trim();
    if (trimmed.length < MIN_CHARS) {
      requestId.current++;
      setMatches([]);
      return;
    }
    const id = ++requestId.current;
    timer.current = setTimeout(async () => {
      try {
        const res = await fetch(`/api/search/autocomplete?${new URLSearchParams({ q: trimmed })}`);
        const body = await res.json();
        if (id === requestId.current) {
          setMatches(res.ok ? ((body.results ?? []) as AutocompleteSuggestion[]).slice(0, MAX_MATCHES) : []);
        }
      } catch {
        if (id === requestId.current) setMatches([]);
      }
    }, DELAY_MS);
  }, []);

  return { matches, lookup, clear };
}
