import { revalidatePath } from "next/cache";

/**
 * `revalidatePath` only works inside an active Next.js request/action
 * context — one Next's own dispatch establishes when a real request hits
 * a route handler or Server Action. Calling the service functions that
 * use this directly (as unit/integration tests do, bypassing Next's
 * dispatch) throws "static generation store missing", even though the
 * same code path works correctly under a real request. This wrapper
 * no-ops on exactly that error so service functions stay directly
 * testable; real production revalidation is unaffected. If it were ever
 * to silently fail in production too, each page's time-based
 * `revalidate` export is the fallback (see app/(public)/*\/page.tsx).
 */
export function safeRevalidatePath(path: string): void {
  try {
    revalidatePath(path);
  } catch (error) {
    if (
      !(error instanceof Error) ||
      !error.message.includes("static generation store")
    ) {
      throw error;
    }
  }
}
