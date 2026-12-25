import { schoolConfig } from "@/config/school.config";

/**
 * Legal audit T1.17 (finding F27): "Not every game is tracked."
 *
 * The site only knows about games the stat crew or a scraper recorded, so a
 * season total can look like a student's full record when it covers only a
 * few games. Put this small note next to any stats so readers know that.
 * Think of it like printing `n = len(games_recorded)` next to an average.
 *
 * It's a Server Component (no "use client"): plain HTML, no JavaScript.
 * The sentence itself lives in config/school.config.ts (`coverageDisclaimer`)
 * so it's written once.
 */
export function CoverageNote({ className = "" }: { className?: string }) {
  return (
    <p
      // data-testid lets tests and browser checks find the note on any page.
      data-testid="coverage-note"
      className={`text-xs leading-relaxed text-muted ${className}`}
    >
      {schoolConfig.coverageDisclaimer}
    </p>
  );
}
