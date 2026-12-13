import type { GameStatus } from "@/lib/game/effective-status";
import { formatStatusLabel } from "@/lib/game/labels";
import { tierClassName } from "@/lib/game/status-pill-tier";

const BASE = "inline-block whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-bold";

/** Game status pill, sentence case. 3-tier treatment per FR-042, see lib/game/status-pill-tier.ts. */
export function StatusPill({ status }: { status: GameStatus }) {
  return (
    <span className={`${BASE} ${tierClassName(status)}`}>
      {formatStatusLabel(status)}
    </span>
  );
}
