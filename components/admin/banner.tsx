import type { ReactNode } from "react";

/**
 * A banner stays at the top of a page until the problem is fixed (plan Q. 30).
 * The meaning is carried by the word ("Problem" / "Heads up"), never by color alone.
 */
export function Banner({
  variant = "warning",
  title,
  children,
}: {
  variant?: "warning" | "danger";
  title: string;
  children?: ReactNode;
}) {
  const colors =
    variant === "danger"
      ? "border-danger text-fg"
      : "border-warning bg-warning-bg text-fg";
  return (
    <div role="alert" className={`rounded-tile border-l-4 px-4 py-3 ${colors}`}>
      <p className="t-body font-semibold">
        <span className={variant === "danger" ? "text-danger" : "text-warning"}>
          {variant === "danger" ? "Problem: " : "Heads up: "}
        </span>
        {title}
      </p>
      {children ? <div className="t-body mt-1 text-muted">{children}</div> : null}
    </div>
  );
}
