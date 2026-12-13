"use client";

import { useState } from "react";
import { AddRosterEntryForm } from "./add-roster-entry-form";
import { BulkRosterForm } from "./bulk-roster-form";

const TAB_ACTIVE =
  "font-display flex-1 min-h-11 rounded-lg bg-maroon px-4 text-xs font-semibold tracking-widest text-white uppercase";
const TAB_INACTIVE =
  "font-display flex-1 min-h-11 rounded-lg border border-gray-200 bg-white px-4 text-xs font-semibold tracking-widest text-navy uppercase hover:bg-gray-50";

/** One-at-a-time/bulk-paste segmented toggle (T032, FR-021 AMENDED) — mobile gets two full-width stacked tabs (FR-044). */
export function RosterEntryPanel({ teamId }: { teamId: string }) {
  const [mode, setMode] = useState<"single" | "bulk">("single");

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-2 sm:flex-row">
        <button
          type="button"
          onClick={() => setMode("single")}
          className={mode === "single" ? TAB_ACTIVE : TAB_INACTIVE}
        >
          One at a time
        </button>
        <button
          type="button"
          onClick={() => setMode("bulk")}
          className={mode === "bulk" ? TAB_ACTIVE : TAB_INACTIVE}
        >
          Bulk paste
        </button>
      </div>
      {mode === "single" ? (
        <AddRosterEntryForm teamId={teamId} />
      ) : (
        <BulkRosterForm teamId={teamId} />
      )}
    </div>
  );
}
