import type { Metadata } from "next";
import { headers } from "next/headers";
import { getClientIpFromHeaders } from "@/lib/http/client-ip";
import { getSearchMode } from "@/lib/ai-search/search-mode";
import { answerQuestion } from "@/lib/ai-search/orchestrator";
import { MAX_QUESTION_LENGTH, type SearchApiResponse } from "@/lib/ai-search/types";
import { SearchChat } from "./search-chat";

export const metadata: Metadata = {
  title: "Ask",
  description: "Ask about Belmont varsity records, scores, schedules and season stats.",
  // the open-ended ?q= space should not be crawled
  robots: { index: false, follow: false },
};

/** Start-screen suggestions. Both work in either search mode. */
const START_SUGGESTIONS = ["Boys soccer record", "Who had the fastest 55m dash last year?"];

interface SearchPageProps {
  searchParams?: Promise<{ q?: string | string[] }>;
}

/**
 * `/search?q=...` is the shareable link. In "router" mode it runs the router only, so opening a
 * link never calls Gemini. In the default "gemini" mode the question is answered by Gemini, using
 * the visitor's own IP so the per-visitor limits, daily cap and one-hour answer cache all apply.
 */
export default async function SearchPage({ searchParams }: SearchPageProps) {
  const params = searchParams ? await searchParams : undefined;
  const raw = Array.isArray(params?.q) ? params?.q[0] : params?.q;
  const question = typeof raw === "string" ? raw.trim().slice(0, MAX_QUESTION_LENGTH) : "";

  let initial: SearchApiResponse | undefined;
  try {
    if (question) {
      if (getSearchMode() === "gemini") {
        const ip = getClientIpFromHeaders(await headers());
        initial = (await answerQuestion(question, [], ip)).response;
      } else {
        initial = (await answerQuestion(question, [], "shared-link", { routerOnly: true })).response;
      }
    }
  } catch {
    // fall through to an empty start screen; the composer still works
  }

  return <SearchChat initialQuestion={initial ? question : undefined} initialResponse={initial} suggestions={question ? [] : START_SUGGESTIONS} />;
}
