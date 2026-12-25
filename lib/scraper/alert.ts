/**
 * FR-015: alert the administrator on scrape failure rather than silently
 * continuing to show a stale schedule. There's no notification service in
 * this project's zero-budget scope (no email/SMS provider in
 * .env.example) — an ERROR-level structured log line (LOG-001/003) is the
 * mechanism, since Vercel's log stream is where the founder, as sole
 * operator, is expected to notice failures (log-based alerting can be
 * wired to Vercel's own alert integrations without any app-level change).
 */
export function alertScraperFailure(input: {
  sport: string;
  gender: string;
  error: unknown;
}): void {
  console.error(
    JSON.stringify({
      level: "ERROR",
      event: "scraper_failure",
      sport: input.sport,
      gender: input.gender,
      message:
        input.error instanceof Error
          ? input.error.message
          : String(input.error),
      timestamp: new Date().toISOString(),
    }),
  );
}
