"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Shield } from "lucide-react";

/**
 * 003-v3-roadmap/admin-panel-ux FR-041 (contracts/admin-nav-logout.md):
 * client-only conditional "Admin" link — SiteHeader itself stays a static
 * server component, so this fetches session status after mount instead.
 * Accepted trade-off (research.md #3): the link pops in after mount
 * rather than being present in the initial HTML.
 */
export function AdminLink() {
  const [isAdmin, setIsAdmin] = useState(false);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/admin/session-status")
      .then((res) => res.json())
      .then((body) => {
        if (!cancelled) {
          setIsAdmin(Boolean(body.isAdmin));
        }
      })
      .catch(() => {
        // Session status couldn't be checked — stay logged out, no link shown.
      });
    return () => {
      cancelled = true;
    };
  }, []);

  if (!isAdmin) {
    return null;
  }

  return (
    <Link
      href="/admin/games"
      className="flex min-h-11 items-center gap-1.5 rounded-ctl px-2 font-semibold text-muted transition-colors hover:text-fg"
    >
      <Shield size={14} />
      Admin
    </Link>
  );
}
