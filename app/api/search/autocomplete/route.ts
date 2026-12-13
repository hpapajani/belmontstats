import { NextRequest, NextResponse } from "next/server";
import { assertNotRateLimited, autocompleteRule } from "@/lib/auth/rate-limit";
import { getClientIpFromHeaders } from "@/lib/http/client-ip";
import { searchSuggestions } from "@/lib/db/search";
import { toErrorResponse } from "@/lib/errors";

/** Thin per ARCH-001 (contracts/autocomplete-api.md `GET /api/search/autocomplete?q=`). */
export async function GET(request: NextRequest): Promise<NextResponse> {
  const { searchParams } = new URL(request.url);
  const q = searchParams.get("q") ?? "";

  try {
    const ip = getClientIpFromHeaders(request.headers);
    await assertNotRateLimited("autocomplete", ip, autocompleteRule);
    const results = await searchSuggestions(q);
    return NextResponse.json({ results });
  } catch (error) {
    const { status, body } = toErrorResponse(error);
    return NextResponse.json(body, { status });
  }
}
