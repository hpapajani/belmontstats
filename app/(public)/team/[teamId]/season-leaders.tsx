import Link from "next/link";
import type { EventLeaders, LeaderMark } from "@/lib/db/track-leaders";
import { formatDistance, formatDuration } from "@/lib/game/labels";

const TH = "px-2.5 py-2 text-xs font-semibold text-muted whitespace-nowrap";
const TD = "px-2.5 py-2 text-sm";

/** One mark, shown as a time or as feet and inches depending on the event. */
function markText(value: number, type: "time" | "distance"): string {
  return type === "time" ? formatDuration(value) : formatDistance(value);
}

function Who({ mark }: { mark: LeaderMark }) {
  const text = mark.names.join(", ");
  return mark.athleteId ? (
    <Link href={`/athlete/${mark.athleteId}`} className="font-semibold hover:text-link">
      {text}
    </Link>
  ) : (
    <span className="font-semibold">{text}</span>
  );
}

/** "Season leaders" card for track teams: the top two marks in each event. */
export function SeasonLeaders({ leaders }: { leaders: EventLeaders[] }) {
  if (leaders.length === 0) return null;
  return (
    <section
      id="leaders"
      className="min-w-0 scroll-mt-20 rounded-panel bg-panel px-4 pt-3.5 pb-3"
    >
      <h2 className="text-[1.0625rem] font-bold">Season leaders</h2>
      <div className="table-scroll mt-1">
        <table className="w-full border-collapse">
          <thead>
            <tr>
              <th className={`${TH} text-left`}>Event</th>
              <th className={`${TH} text-left`}>Leader</th>
              <th className={`${TH} text-center`}>Mark</th>
              <th className={`${TH} text-center`}>2nd best</th>
            </tr>
          </thead>
          <tbody>
            {leaders.map((ev) => {
              const [first, second] = ev.top;
              return (
                <tr key={ev.eventName} className="border-t border-line">
                  <td className={`${TD} font-semibold whitespace-nowrap`}>{ev.eventName}</td>
                  <td className={TD}>{first && <Who mark={first} />}</td>
                  <td className={`${TD} text-center font-semibold tabular-nums whitespace-nowrap`}>
                    {first ? markText(first.value, ev.resultType) : "-"}
                  </td>
                  <td className={`${TD} text-center tabular-nums whitespace-nowrap`}>
                    {second ? markText(second.value, ev.resultType) : "-"}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
