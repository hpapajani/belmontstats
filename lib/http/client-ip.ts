import { headers } from "next/headers";

/** Vercel sets x-forwarded-for on every request; used for rate-limit keys and audit trail IP capture. */
export function getClientIpFromHeaders(headerList: Headers): string {
  const forwardedFor = headerList.get("x-forwarded-for");
  return forwardedFor?.split(",")[0]?.trim() ?? "unknown";
}

/**
 * For Server Actions, which don't receive a Request object directly —
 * relies on next/headers' request-scoped context, so it only works when
 * actually invoked through Next's own request handling (not when a
 * function is called directly, e.g. in a test). Route handlers should use
 * `getClientIpFromHeaders(request.headers)` instead, since they already
 * have the request object and it works in both contexts.
 */
export async function getClientIp(): Promise<string> {
  const headerList = await headers();
  return getClientIpFromHeaders(headerList);
}
