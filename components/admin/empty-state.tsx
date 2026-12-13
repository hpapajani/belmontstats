import type { ReactNode } from "react";

/** An empty state always gives a reason and, when possible, a next action (plan Q. 13). */
export function EmptyState({
  message,
  action,
}: {
  message: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center gap-3 py-4">
      <p className="t-body text-muted">{message}</p>
      {action}
    </div>
  );
}
