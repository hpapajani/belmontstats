"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { RefreshCw } from "lucide-react";
import { btn } from "@/components/admin/page-template";
import { formatClock } from "@/lib/admin/format";

/**
 * "Updated 4:12 PM  [Refresh]" for the Today group (plan Q. 17). There is no auto-refresh on purpose:
 * pressing Refresh re-reads the page's data from the server and updates the time.
 */
export function RefreshButton({ renderedAt }: { renderedAt: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [updated, setUpdated] = useState(renderedAt);

  // After a refresh finishes the server hands us a new renderedAt.
  useEffect(() => setUpdated(renderedAt), [renderedAt]);

  return (
    <div className="flex items-center gap-2">
      <span className="t-label" aria-live="polite">
        Updated {formatClock(new Date(updated))}
      </span>
      <button type="button" disabled={pending} onClick={() => start(() => router.refresh())} className={`${btn.base} ${btn.quiet}`}>
        <RefreshCw size={14} aria-hidden="true" className={pending ? "animate-spin" : ""} />
        {pending ? "Refreshing" : "Refresh"}
      </button>
    </div>
  );
}
