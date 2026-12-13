import type { BoxScoreStats } from "@/lib/db/box-score-read";
import { formatDistance, formatDuration } from "@/lib/game/labels";
import { compareEvents, formatEventName } from "@/lib/game/marks";
import { Mark, PrKey } from "@/components/pr-mark";

const TH =
  "px-2.5 py-2.5 sm:p-3 text-left text-xs font-semibold text-muted whitespace-nowrap";
// Same as TH but centered. TH already says text-left, so a second alignment
// class on top of it could lose the tie; this one has only text-center.
const TH_CENTER =
  "px-2.5 py-2.5 sm:p-3 text-center text-xs font-semibold text-muted whitespace-nowrap";
const TD = "px-2.5 py-2.5 sm:p-3 text-sm";
const TD_NUM =
  "px-2.5 py-2.5 sm:p-3 text-center text-sm font-semibold tabular-nums whitespace-nowrap";
const STICKY_COL = "sticky left-0 z-10 bg-panel border-r border-line";

/** Column key to abbreviation and full label. Unknown keys fall back to a spaced label. */
const COLUMN_LABELS: Record<string, [string, string]> = {
  goals: ["G", "Goals"],
  assists: ["A", "Assists"],
  shots: ["SH", "Shots"],
  saves: ["SV", "Saves"],
  kills: ["K", "Kills"],
  digs: ["D", "Digs"],
  aces: ["ACE", "Aces"],
  blocks: ["BLK", "Blocks"],
  atBats: ["AB", "At bats"],
  hits: ["H", "Hits"],
  runs: ["R", "Runs"],
  rbis: ["RBI", "Runs batted in"],
  walks: ["BB", "Walks"],
  strikeouts: ["SO", "Strikeouts"],
  tries: ["T", "Tries"],
  conversions: ["CV", "Conversions"],
  penaltyGoals: ["PG", "Penalty goals"],
  points: ["PTS", "Points"],
  rebounds: ["REB", "Rebounds"],
  steals: ["STL", "Steals"],
  turnovers: ["TO", "Turnovers"],
  fouls: ["PF", "Personal fouls"],
  timeSeconds: ["Time", "Time"],
  place: ["Pl", "Place"],
};

function columnLabel(key: string): [string, string] {
  const known = COLUMN_LABELS[key];
  if (known) return known;
  const spaced = key.replace(/([A-Z])/g, " $1").toLowerCase();
  const full = spaced.charAt(0).toUpperCase() + spaced.slice(1);
  return [full, full];
}

/** Highest positive value per numeric column, which gets the team-color chip. */
function columnMax(
  rows: Record<string, unknown>[],
  key: string,
): number | null {
  let max = 0;
  for (const r of rows) {
    const v = r[key];
    if (typeof v === "number" && v > max) max = v;
  }
  return max > 0 ? max : null;
}

/** Renders the recorded stat rows in whatever shape this game's sport uses. */
export function BoxScoreTable({ stats }: { stats: BoxScoreStats }) {
  if (stats.rows.length === 0) {
    return (
      <p className="text-muted">No statistics were recorded for this game.</p>
    );
  }

  if (stats.kind === "flat") {
    const columns = Object.keys(stats.rows[0]!).filter(
      (key) => key !== "athleteId" && key !== "firstName" && key !== "lastName",
    );
    const rows = stats.rows as unknown as Record<string, unknown>[];
    return (
      <div className="table-scroll">
        <table className="w-full border-collapse">
          <thead>
            <tr>
              <th className={`${TH} ${STICKY_COL}`}>Athlete</th>
              {columns.map((c) => {
                const [abbr, full] = columnLabel(c);
                return (
                  <th key={c} className={`${TH} text-center`}>
                    <abbr title={full} className="no-underline">
                      {abbr}
                    </abbr>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {stats.rows.map((row) => (
              <tr key={row.athleteId} className="border-t border-line">
                <td
                  className={`${TD} ${STICKY_COL} font-semibold whitespace-nowrap`}
                >
                  {row.firstName} {row.lastName}
                </td>
                {columns.map((c) => {
                  const value = row[c];
                  const max = c === "timeSeconds" ? null : columnMax(rows, c);
                  const isLeader =
                    max !== null && typeof value === "number" && value === max;
                  return (
                    <td key={c} className={TD_NUM}>
                      {c === "timeSeconds" ? (
                        formatDuration(value as number)
                      ) : isLeader ? (
                        <span className="inline-block min-w-[30px] rounded-chip bg-team px-2 py-px font-extrabold text-white">
                          {value as number}
                        </span>
                      ) : (
                        (value as number)
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }

  if (stats.kind === "tennis") {
    return (
      <div className="table-scroll">
        <table className="w-full border-collapse">
          <thead>
            <tr>
              <th className={`${TH} ${STICKY_COL}`}>Athlete</th>
              <th className={`${TH} text-center`}>Result</th>
              <th className={`${TH} text-center`}>Sets won</th>
              <th className={`${TH} text-center`}>Sets lost</th>
            </tr>
          </thead>
          <tbody>
            {stats.rows.map((row) => (
              <tr key={row.athleteId} className="border-t border-line">
                <td
                  className={`${TD} ${STICKY_COL} font-semibold whitespace-nowrap`}
                >
                  {row.firstName} {row.lastName}
                </td>
                <td
                  className={`px-2.5 py-2.5 text-center text-sm font-bold capitalize sm:p-3 ${
                    row.matchResult === "win" ? "text-win" : "text-loss"
                  }`}
                >
                  {row.matchResult}
                </td>
                <td className={TD_NUM}>{row.setsWon}</td>
                <td className={TD_NUM}>{row.setsLost}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }

  // Track & field: results read event by event (like an official results
  // sheet), not athlete by athlete. First, flip the data around: instead of
  // "athlete -> their events", build "event -> everyone who ran it".
  type Line = {
    names: string[]; // one name, or four for a relay
    resultType?: "time" | "distance";
    resultValue: number;
    place: number | null;
    isPr: boolean;
  };
  const byEvent = new Map<
    string,
    { eventName: string; resultType?: "time" | "distance"; lines: Line[] }
  >();
  for (const athlete of stats.rows) {
    for (const event of athlete.events) {
      const label = formatEventName(event.eventName); // "100 Meter Dash" -> "100m"
      const group = byEvent.get(label) ?? {
        eventName: label,
        resultType: event.resultType,
        lines: [],
      };
      byEvent.set(label, group);
      const name = `${athlete.firstName} ${athlete.lastName}`;
      // A relay is stored once per runner with the same time. Merge those
      // identical rows into a single line listing every runner.
      const isRelay = /Relay$/i.test(label);
      const twin = isRelay
        ? group.lines.find(
            (l) =>
              l.resultValue === event.resultValue && l.place === event.place,
          )
        : undefined;
      if (twin) {
        twin.names.push(name);
      } else {
        group.lines.push({
          names: [name],
          resultType: event.resultType,
          resultValue: event.resultValue,
          place: event.place,
          isPr: event.isPr === true,
        });
      }
    }
  }
  // Events in official meet order (runs, relays, field events).
  const events = [...byEvent.values()].sort(compareEvents);

  return (
    <div className="space-y-5">
      <PrKey />
      {events.map((ev) => {
        // Winner first: by place when known, otherwise best mark first.
        const lines = [...ev.lines].sort((a, b) =>
          a.place !== null && b.place !== null
            ? a.place - b.place
            : a.place !== null
              ? -1
              : b.place !== null
                ? 1
                : ev.resultType === "time"
                  ? a.resultValue - b.resultValue
                  : b.resultValue - a.resultValue,
        );
        return (
          <div key={ev.eventName}>
            <h3 className="mb-1 text-[0.9375rem] font-bold">{ev.eventName}</h3>
            <div className="table-scroll">
              <table className="w-full border-collapse">
                <thead>
                  <tr>
                    <th className={TH}>Place</th>
                    <th className={TH}>
                      {ev.eventName.endsWith("Relay") ? "Team" : "Athlete"}
                    </th>
                    <th className={TH_CENTER}>Mark</th>
                  </tr>
                </thead>
                <tbody>
                  {lines.map((line, i) => (
                    <tr key={i} className="border-t border-line">
                      <td className={`${TD} tabular-nums`}>
                        {line.place ?? "-"}
                      </td>
                      <td className={`${TD} font-semibold`}>
                        {line.names.join(", ")}
                      </td>
                      <td className={TD_NUM}>
                        <Mark
                          isPr={line.isPr}
                          text={
                            line.resultType === "time"
                              ? formatDuration(line.resultValue)
                              : formatDistance(line.resultValue)
                          }
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        );
      })}
    </div>
  );
}
