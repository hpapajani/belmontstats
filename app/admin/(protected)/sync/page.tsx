import type { Metadata } from "next";
import { AdminPage } from "@/components/admin/page-template";
import { Banner } from "@/components/admin/banner";
import { formatWhen } from "@/lib/admin/format";
import { getSourceRows, type SourceStatus } from "@/lib/scraper/sync-log";
import { SyncTriggerButton } from "./sync-trigger-button";

export const metadata: Metadata = { title: "Sync · Admin" };
export const dynamic = "force-dynamic";

/** Which URL piece each source's Run now button calls, and its button text. */
const RUN: Record<string, { route: string; label: string }> = {
  maxpreps_schedule: { route: "maxpreps", label: "Update schedules" },
  athleticnet: { route: "athleticnet", label: "Run now" },
  maxpreps_backfill: { route: "maxpreps-backfill", label: "Run backfill" },
};

// The word carries the meaning, color only helps.
const STATUS_TEXT: Record<SourceStatus, { word: string; className: string }> = {
  ok: { word: "Working", className: "text-win" },
  stale: { word: "Stale", className: "text-warning" },
  failing: { word: "Failing", className: "text-danger" },
  not_set_up: { word: "Not set up", className: "text-muted" },
};

/**
 * Sync: one row per data source (what it updates, last run, result, next run, status, Run now).
 * Everything comes from getSourceRows(), which reads the sync_run log table.
 */
export default async function SyncPage() {
  const rows = await getSourceRows();
  const now = new Date();
  // A banner only for sources that are SET UP and are failing or stale (a not-set-up source is not a problem).
  const problems = rows.filter((r) => r.status === "failing" || r.status === "stale");

  return (
    <AdminPage title="Sync">
      <div className="space-y-4">
        {problems.map((r) => (
          <Banner key={r.key} variant={r.status === "failing" ? "danger" : "warning"} title={`${r.label} is ${r.status === "failing" ? "failing" : "out of date"}.`}>
            Last run: {formatWhen(r.lastRunAt, now)}. {r.lastResult}
          </Banner>
        ))}

        <ul className="border-t border-line">
          {rows.map((r) => {
            const run = RUN[r.key]!;
            const st = STATUS_TEXT[r.status];
            return (
              <li key={r.key} className="grid gap-3 border-b border-line py-4 md:grid-cols-[minmax(0,20rem)_minmax(0,1fr)_13rem] md:items-start">
                <div>
                  <h2 className="t-section">{r.label}</h2>
                  <p className="t-body text-muted">{r.updates}</p>
                  <p className={`t-label mt-1 font-semibold ${st.className}`}>{st.word}</p>
                </div>
                <dl className="t-body grid grid-cols-[6rem_minmax(0,1fr)] gap-x-3 gap-y-1">
                  <dt className="t-label">Last run</dt>
                  <dd>{formatWhen(r.lastRunAt, now)}</dd>
                  <dt className="t-label">Result</dt>
                  <dd className="break-words">{r.lastResult}</dd>
                  <dt className="t-label">Next run</dt>
                  <dd>{r.onCron ? (r.nextRunAt ? `${formatWhen(r.nextRunAt, now)} (runs daily)` : "Runs daily") : "Manual only"}</dd>
                </dl>
                <SyncTriggerButton route={run.route} label={run.label} disabledReason={r.notSetUpReason} />
              </li>
            );
          })}
        </ul>
      </div>
    </AdminPage>
  );
}
