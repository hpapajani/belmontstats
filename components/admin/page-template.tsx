import type { ReactNode } from "react";

/**
 * The cardless admin page template (plan section 7.1).
 *
 * Every admin page is: a header (title, ONE main action, optional filters),
 * then one full-width surface made of sections separated by a heading and a
 * thin divider. No boxes inside boxes. Think of it like a Python function
 * `page(title, action, filters, children)` so every page looks the same.
 */
export function AdminPage({
  title,
  action,
  filters,
  children,
}: {
  title: string;
  /** The one main action for this screen (for example the "Add game" button). */
  action?: ReactNode;
  /** Search boxes and dropdowns that narrow what the page shows. */
  filters?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="space-y-6">
      <header className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* The one <h1> on the page (accessibility floor #6). */}
          <h1 className="t-page-title text-fg">{title}</h1>
          {action}
        </div>
        {filters ? <div className="flex flex-wrap items-center gap-3">{filters}</div> : null}
      </header>
      <div>{children}</div>
    </div>
  );
}

/** One section: a heading, optional note/aside, a 1px divider above (except the first), then content. */
export function AdminSection({
  title,
  note,
  aside,
  children,
}: {
  title: string;
  /** Small muted text under the heading, for example "games from the last 14 days". */
  note?: string;
  /** Right-aligned extras such as "Updated 4:12 PM" and a Refresh button. */
  aside?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="border-t border-line py-5 first:border-t-0 first:pt-0">
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h2 className="t-section text-fg">{title}</h2>
          {note ? <p className="t-label">{note}</p> : null}
        </div>
        {aside}
      </div>
      {children}
    </section>
  );
}

/** Shared button looks, so every page uses the same few styles. `primary` is the one maroon action per screen. */
export const btn = {
  base: "t-button inline-flex min-h-11 items-center justify-center gap-2 rounded-ctl px-4 transition disabled:cursor-not-allowed disabled:opacity-50",
  primary: "bg-team text-white hover:opacity-90",
  secondary: "border border-line bg-panel text-fg hover:bg-raise",
  danger: "bg-danger text-danger-fg hover:opacity-90",
  quiet: "text-link hover:bg-raise",
} as const;

export const field =
  "min-h-11 w-full rounded-ctl border border-muted bg-raise px-3 text-[15px] text-fg placeholder:text-muted";
