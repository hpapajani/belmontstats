import Link from "next/link";
import type { PersonalRecord, SportSummary } from "@/lib/rollup";
import {
  formatDistance,
  formatDuration,
  formatOpponentName,
} from "@/lib/game/labels";
import { formatDisplayDate } from "@/lib/game/format-date";
import { formatEventName } from "@/lib/game/marks";
import { Mark, PrKey } from "@/components/pr-mark";

const FIELD_LABELS: Record<string, string> = {
  goals: "Goals",
  assists: "Assists",
  shots: "Shots",
  saves: "Saves",
  kills: "Kills",
  digs: "Digs",
  aces: "Aces",
  blocks: "Blocks",
  atBats: "At bats",
  hits: "Hits",
  runs: "Runs",
  rbis: "RBIs",
  walks: "Walks",
  strikeouts: "Strikeouts",
  strokes: "Strokes",
  parRelative: "Relative to par",
};

const TH =
  "px-2.5 py-2 sm:p-2 text-left text-xs font-semibold text-muted whitespace-nowrap";
const TD = "px-2.5 py-2 sm:p-2 text-sm";

/** Renders one team's season summary in whatever shape its sport uses. */
export function SeasonSummary({ summary }: { summary: SportSummary }) {
  if (summary.kind === "totals") {
    return (
      <dl className="grid grid-cols-[repeat(auto-fit,minmax(88px,1fr))] gap-2 rounded-panel bg-team p-4 text-white">
        {Object.entries(summary.totals).map(([field, value]) => (
          <div key={field} className="py-1.5 text-center">
            <dd className="order-first text-[1.75rem] leading-[1.1] font-extrabold tabular-nums">
              {value}
            </dd>
            <dt className="text-[0.8125rem] text-team-2">
              {FIELD_LABELS[field] ?? field}
            </dt>
          </div>
        ))}
      </dl>
    );
  }

  if (summary.kind === "record") {
    return (
      <p className="rounded-panel bg-team p-4 text-3xl font-extrabold text-white tabular-nums">
        {summary.wins}-{summary.losses}
        {summary.setsWon !== undefined
          ? ` (sets: ${summary.setsWon}-${summary.setsLost})`
          : ""}
      </p>
    );
  }

  const hasEvents = summary.entries.some((e) => e.eventName !== undefined);
  const anyPr = summary.entries.some((e) => e.isPr);
  return (
    <div className="grid gap-3">
      {summary.records && summary.records.length > 0 && (
        <PersonalRecords records={summary.records} />
      )}
    <div className="rounded-panel bg-panel px-4 py-2">
      {hasEvents && anyPr && (
        <div className="pt-2">
          <PrKey />
        </div>
      )}
      <div className="table-scroll">
        <table className="w-full border-collapse">
          <thead>
            <tr>
              <th className={TH}>Date</th>
              <th className={TH}>Opponent</th>
              {hasEvents && <th className={TH}>Event</th>}
              <th className={`${TH} text-center`}>Result</th>
              <th className={`${TH} text-center`}>Place</th>
            </tr>
          </thead>
          <tbody>
            {summary.entries.map((entry, i) => (
              <tr key={i} className="border-t border-line">
                <td
                  className={`${TD} whitespace-nowrap text-muted tabular-nums`}
                >
                  {formatDisplayDate(entry.date)}
                </td>
                <td className={`${TD} font-semibold`}>
                  {formatOpponentName(entry.opponent)}
                </td>
                {hasEvents && (
                  <td className={TD}>
                    {formatEventName(entry.eventName ?? "")}
                  </td>
                )}
                <td className="px-2.5 py-2 text-center text-sm font-bold whitespace-nowrap tabular-nums sm:p-2.5">
                  {entry.resultValue === undefined ? (
                    "-"
                  ) : (
                    <Mark
                      isPr={entry.isPr}
                      text={
                        entry.resultType === "time"
                          ? formatDuration(entry.resultValue)
                          : formatDistance(entry.resultValue)
                      }
                    />
                  )}
                </td>
                <td className={`${TD} text-center tabular-nums`}>
                  {entry.place ?? "-"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
    </div>
  );
}

/** Career bests: one row per event, in official meet order (runs, relays, field). */
function PersonalRecords({ records }: { records: PersonalRecord[] }) {
  return (
    <div className="rounded-panel bg-panel px-4 py-2">
      <h3 className="pt-1 text-[0.9375rem] font-bold">Personal records</h3>
      <div className="table-scroll">
        <table className="w-full border-collapse">
          <thead>
            <tr>
              <th className={TH}>Event</th>
              <th className={`${TH} text-center`}>PR</th>
              <th className={TH}>Meet</th>
              <th className={TH}>Date</th>
            </tr>
          </thead>
          <tbody>
            {records.map((r) => (
              <tr key={r.eventName} className="border-t border-line">
                <td className={`${TD} font-semibold whitespace-nowrap`}>{r.eventName}</td>
                <td className="px-2.5 py-2 text-center text-sm font-bold whitespace-nowrap tabular-nums sm:p-2.5">
                  {r.resultType === "time"
                    ? formatDuration(r.resultValue)
                    : formatDistance(r.resultValue)}
                </td>
                <td className={TD}>
                  <Link href={`/box-score/${r.gameId}`} className="hover:text-link hover:underline">
                    {formatOpponentName(r.opponent)}
                  </Link>
                </td>
                <td className={`${TD} whitespace-nowrap text-muted tabular-nums`}>
                  {formatDisplayDate(r.date)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
