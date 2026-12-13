"use client";

import { useEffect, useId, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Loader2, Search } from "lucide-react";
import { KIND_LABEL, useAutocomplete } from "@/components/use-autocomplete";
import { SuggestionIcon } from "@/components/suggestion-icon";

/**
 * Header search box. Typing shows a quick list of players, teams, games and
 * common questions (from the autocomplete route, no AI call). Choosing a player,
 * team or game goes straight to it; choosing a question or pressing Enter opens
 * the chat at /search?q=. Hidden on the search page, where the chat input
 * replaces it.
 */
export function HeaderSearch() {
  const pathname = usePathname();
  const router = useRouter();
  const listId = useId();
  const inputId = "header-search-input";
  const [query, setQuery] = useState("");
  const { matches, lookup, clear } = useAutocomplete();
  const root = useRef<HTMLFormElement>(null);
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    function onPointerDown(e: PointerEvent) {
      if (root.current && !root.current.contains(e.target as Node)) clear();
    }
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [clear]);

  useEffect(() => {
    const root = document.documentElement;
    const update = () => {
      if (window.scrollY > 8) root.setAttribute("data-scrolled", "");
      else root.removeAttribute("data-scrolled");
    };
    update();
    window.addEventListener("scroll", update, { passive: true });
    return () => {
      window.removeEventListener("scroll", update);
      root.removeAttribute("data-scrolled");
    };
  }, []);

  if (pathname === "/search") {
    return null;
  }

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = query.trim().slice(0, 200);
    if (!trimmed || pending) return;
    clear();
    startTransition(() => {
      router.push(`/search?q=${encodeURIComponent(trimmed)}`);
    });
  }

  const open = matches.length > 0;

  return (
    <form
      ref={root}
      role="search"
      onSubmit={onSubmit}
      aria-busy={pending}
      className="search-orbit relative col-span-2 w-full min-[820px]:order-2 min-[820px]:col-span-1 min-[820px]:min-w-0"
      onKeyDown={(e) => {
        if (e.key === "Escape") clear();
      }}
    >
      <label htmlFor={inputId} className="sr-only">
        Search players, teams, games and questions
      </label>
      <input
        id={inputId}
        type="text"
        role="combobox"
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete="list"
        autoComplete="off"
        enterKeyHint="send"
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
          lookup(e.target.value);
        }}
        placeholder="Ask about any team, game or player"
        className="h-11 w-full rounded-search border border-transparent bg-raise pr-14 pl-5 text-base text-fg shadow-[0_0_14px_rgba(40,85,155,0.45)] outline-none transition-shadow duration-500 ease-in-out placeholder:text-muted hover:shadow-[0_0_28px_rgba(40,85,155,0.65)] focus:border-[#28559b] focus:ring-2 focus:ring-[#28559b] focus:shadow-[0_0_20px_rgba(40,85,155,0.7)]"
      />
      <button
        type="submit"
        aria-label="Search"
        className="absolute top-1 right-1 grid h-9 w-9 place-items-center rounded-full bg-[#d0e1f4] text-[#28559b] transition-colors hover:bg-[#bcd3ee]"
      >
        {pending ? <Loader2 size={18} className="animate-spin" /> : <Search size={18} />}
      </button>
      {pending && <span className="progress-line" aria-hidden="true" />}
      <ul
        id={listId}
        role="listbox"
        aria-label="Suggestions"
        hidden={!open}
        className="absolute top-[calc(100%+6px)] right-0 left-0 z-50 rounded-ctl border border-line bg-panel p-1.5"
      >
        {matches.map((m) => (
          <li key={`${m.kind}:${m.id}`} role="option" aria-selected="false">
            <Link
              href={m.url}
              onClick={clear}
              className="flex min-h-11 items-center justify-between gap-3 rounded-chip px-3 font-semibold hover:bg-raise focus-visible:bg-raise"
            >
              <span className="min-w-0 py-2">{m.label}</span>
              {KIND_LABEL[m.kind] ? (
                <small className="shrink-0 text-[0.8125rem] font-medium text-muted">{KIND_LABEL[m.kind]}</small>
              ) : (
                <SuggestionIcon match={m} />
              )}
            </Link>
          </li>
        ))}
      </ul>
    </form>
  );
}
