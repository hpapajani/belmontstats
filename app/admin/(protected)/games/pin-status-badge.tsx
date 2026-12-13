/**
 * FR-005 (003-v3-roadmap/admin-panel-ux): PIN status visible on the games
 * list without opening the edit view. Shows active/revoked only — not the
 * PIN code itself, which is stored as a hash (SEC-002) and only ever
 * shown transiently right after a regenerate/create action, unchanged
 * from the existing pattern.
 */
export function PinStatusBadge({ status }: { status: "active" | "revoked" }) {
  if (status === "revoked") {
    return (
      <span className="font-display inline-flex items-center rounded-full bg-red-50 px-2.5 py-1 text-xs font-semibold tracking-wide text-red-700 uppercase">
        PIN revoked
      </span>
    );
  }
  return (
    <span className="font-display inline-flex items-center rounded-full border border-gray-400 bg-white px-2.5 py-1 text-xs font-semibold tracking-wide text-gray-700 uppercase">
      PIN active
    </span>
  );
}
