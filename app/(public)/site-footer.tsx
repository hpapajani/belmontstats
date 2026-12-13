import Link from "next/link";
import { schoolConfig } from "@/config/school.config";

/**
 * Footer shown on every public page (legal audit T1.2 + T1.12, finding F4).
 * Its main job is the "not official" line: people landing on any page, not
 * just About, must be able to see that this site is not run by the school.
 * It is a Server Component (no "use client"), so it is plain HTML sent to the
 * browser with no JavaScript cost.
 *
 * Both disclaimer sentences come from config/school.config.ts (T1.13, T1.18),
 * so changing the wording there changes it everywhere.
 */
export function SiteFooter() {
  const { takedownContactEmail, photographers, affiliationDisclaimer, coverageDisclaimer } =
    schoolConfig;
  return (
    <footer className="mt-8 border-t border-line pt-4 text-xs leading-relaxed text-muted">
      <p>{affiliationDisclaimer}</p>
      {/* T1.18: "not every game is tracked" on every page, even ones that
          forget to include <CoverageNote />. */}
      <p className="mt-1">{coverageDisclaimer}</p>
      <p className="mt-1">
        Photos:{" "}
        {photographers.map((p, i) => (
          <span key={p.handle}>
            {i > 0 && " and "}
            <a href={p.url} className="underline" rel="noopener noreferrer" target="_blank">
              {p.name} (@{p.handle})
            </a>
          </span>
        ))}
        .
      </p>
      <p className="mt-1">
        {/* T1.16: just "Privacy" now; the removal-request system is a later
            TODO. If takedownContactEmail is set, the email shows up again. */}
        <Link href="/privacy" className="underline">
          Privacy
        </Link>
        {takedownContactEmail && (
          <>
            {" · "}
            <a href={`mailto:${takedownContactEmail}`} className="underline">
              {takedownContactEmail}
            </a>
          </>
        )}
      </p>
    </footer>
  );
}
