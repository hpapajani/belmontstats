import { getTableColumns } from "drizzle-orm";
import type { PgTable } from "drizzle-orm/pg-core";
import {
  gameStatBasketball,
  gameStatCrossCountry,
  gameStatDiamond,
  gameStatGolf,
  gameStatInvasion,
  gameStatRugby,
  gameStatTennis,
  gameStatTrackField,
  gameStatVolleyball,
  gameStatWrestling,
} from "@/schema";

/**
 * THE one list of every per-game stat table that has an `athlete_id` column.
 *
 * Merging two athletes must move rows in ALL of these. If you add a new stat
 * table and forget it here, the database would refuse to delete the merged-away
 * athlete (foreign key) - and the guard test in tests/integration/athlete-tables.test.ts
 * fails first, so you find out in development, not in production.
 *
 * kind:
 *   "counts" = plain counting stats (goals, hits...). Two rows for one game CAN be added together.
 *   "marks"  = times, places, distances, match results. Adding them is meaningless,
 *              so the admin can only keep one side or type values by hand.
 */
export interface StatTableInfo {
  /** Real database table name (used by the guard test). */
  sqlName: string;
  /** Drizzle table object. `any`-typed columns because each table has different stat columns. */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  table: PgTable & Record<string, any>;
  kind: "counts" | "marks";
  /** Column names (JS names) that together identify "the same entry": game, plus event for track. */
  keyColumns: readonly string[];
  /** Human label for the merge screen. */
  label: string;
}

export const STAT_TABLES: readonly StatTableInfo[] = [
  { sqlName: "game_stat_invasion", table: gameStatInvasion, kind: "counts", keyColumns: ["gameId"], label: "Goals, assists, shots, saves" },
  { sqlName: "game_stat_volleyball", table: gameStatVolleyball, kind: "counts", keyColumns: ["gameId"], label: "Volleyball" },
  { sqlName: "game_stat_diamond", table: gameStatDiamond, kind: "counts", keyColumns: ["gameId"], label: "Baseball / softball" },
  { sqlName: "game_stat_rugby", table: gameStatRugby, kind: "counts", keyColumns: ["gameId"], label: "Rugby" },
  { sqlName: "game_stat_basketball", table: gameStatBasketball, kind: "counts", keyColumns: ["gameId"], label: "Basketball" },
  { sqlName: "game_stat_cross_country", table: gameStatCrossCountry, kind: "marks", keyColumns: ["gameId"], label: "Cross country" },
  { sqlName: "game_stat_track_field", table: gameStatTrackField, kind: "marks", keyColumns: ["gameId", "eventName"], label: "Track and field" },
  { sqlName: "game_stat_tennis", table: gameStatTennis, kind: "marks", keyColumns: ["gameId"], label: "Tennis" },
  // Retired sports: no code uses them, but their tables still have an athlete foreign key.
  { sqlName: "game_stat_golf", table: gameStatGolf, kind: "marks", keyColumns: ["gameId"], label: "Golf (retired)" },
  { sqlName: "game_stat_wrestling", table: gameStatWrestling, kind: "marks", keyColumns: ["gameId"], label: "Wrestling (retired)" },
];

/** Other tables with an athlete_id that merge handles by hand (not as stat rows). */
export const OTHER_ATHLETE_TABLES = ["roster_entry", "game_event", "athlete_nickname"] as const;

/** Columns of a stat table that hold numbers you may add or type in (everything except the keys). */
export function numericColumns(info: StatTableInfo): string[] {
  const cols = getTableColumns(info.table);
  return Object.entries(cols)
    .filter(([name, col]) => col.dataType === "number" && name !== "athleteId" && !info.keyColumns.includes(name))
    .map(([name]) => name);
}

/** A stable text key for one entry, e.g. "game-uuid" or "game-uuid|100m". */
export function rowKey(info: StatTableInfo, row: Record<string, unknown>): string {
  return info.keyColumns.map((c) => String(row[c])).join("|");
}
