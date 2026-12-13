import { getSyncHealth } from "@/lib/scraper/sync-lock";
import { SyncTriggerButton } from "./sync-trigger-button";

export const dynamic = "force-dynamic";

function formatLastSuccess(lastSuccessAt: Date | null): string {
  if (!lastSuccessAt) {
    return "never";
  }
  return lastSuccessAt.toISOString().slice(0, 10);
}

/**
 * Admin sync screen (T064, FR-030/FR-038 AMENDED, FR-041): MileSplit
 * manual-trigger button plus a sync-health warning banner
 * when it hasn't succeeded in 14+ days (FR-038, SC-014).
 */
export default async function SyncPage() {
  // SwimCloud was removed 2026-12-12 (legal audit T2.10: swim & dive dropped).
  const milesplit = await getSyncHealth("milesplit");
  const staleSources = [
    milesplit.stale && {
      name: "MileSplit",
      lastSuccessAt: milesplit.lastSuccessAt,
    },
  ].filter((s): s is { name: string; lastSuccessAt: Date | null } =>
    Boolean(s),
  );

  return (
    <>
      <h1 className="athletic-title text-2xl font-bold text-navy">Sync</h1>

      {staleSources.length > 0 && (
        <section className="rounded-2xl border border-amber-300 bg-amber-50 p-6 shadow-sm">
          <h2 className="font-display text-sm font-semibold tracking-wider text-amber-800 uppercase">
            Sync health warning
          </h2>
          <ul className="mt-2 space-y-1 text-sm text-amber-900">
            {staleSources.map((s) => (
              <li key={s.name}>
                {s.name} sync hasn&apos;t succeeded since{" "}
                {formatLastSuccess(s.lastSuccessAt)}.
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="rounded-2xl border border-navy/20 bg-white p-6 shadow-sm dark:border-gray-800 dark:bg-gray-900">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="font-display text-base font-semibold tracking-wider text-navy uppercase dark:text-white">
              Schedule Scan
            </h2>
            <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
              Scans all configured varsity sport schedules (MaxPreps, MileSplit) and updates upcoming
              games and events across all teams without duplicate records. Runs automatically every 6 hours;
              trigger on-demand to pick up changes immediately.
            </p>
          </div>
        </div>
        <div className="mt-4">
          <SyncTriggerButton source="maxpreps" label="All Schedules" />
        </div>
      </section>

      <section className="rounded-2xl border border-gray-100 bg-white p-6 shadow-sm">
        <h2 className="font-display text-sm font-semibold tracking-wider text-navy uppercase">
          MileSplit
        </h2>
        <p className="mt-1 text-sm text-gray-500">
          Last successful sync: {formatLastSuccess(milesplit.lastSuccessAt)}
        </p>
        <div className="mt-3">
          <SyncTriggerButton source="milesplit" label="MileSplit" />
        </div>
      </section>
    </>
  );
}
