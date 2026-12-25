"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Pencil } from "lucide-react";

/**
 * A pencil in the corner of an athlete's public profile, shown ONLY to a logged-in admin.
 *
 * Why it asks the server after the page loads (instead of the page checking the login itself):
 * the athlete page is cached for 5 minutes and shared by every visitor. If the page read the
 * login cookie while being built, it could no longer be cached. So the page always renders
 * without the pencil, and this small piece of browser code then asks
 * /api/admin/session-status "am I an admin?" and reveals the pencil when the answer is yes.
 * (Same trick the "Admin" link in the site header uses.)
 *
 * Hiding the pencil is only a convenience. The edit page and every edit API check the
 * admin login on the SERVER, so a visitor who guesses the URL still gets nothing.
 */
export function EditAthleteButton({ athleteId }: { athleteId: string }) {
  // null = "haven't heard back yet". We show nothing until the answer is a clear yes.
  const [isAdmin, setIsAdmin] = useState<boolean | null>(null);

  useEffect(() => {
    let cancelled = false; // Ignore a late answer if the page was already closed.
    fetch("/api/admin/session-status")
      .then((res) => res.json() as Promise<{ isAdmin?: boolean }>)
      .then((body) => {
        if (!cancelled) setIsAdmin(body.isAdmin === true);
      })
      .catch(() => {
        // Offline or failed check: act like a normal visitor (no pencil).
        if (!cancelled) setIsAdmin(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  if (!isAdmin) return null;

  return (
    <Link
      href={`/admin/athletes/${athleteId}`}
      aria-label="Edit this athlete"
      title="Edit this athlete"
      // 44px tap target (phone rule). The frosted-dark circle keeps it readable on any banner photo.
      className="absolute top-2 right-2 flex h-11 w-11 items-center justify-center rounded-full bg-black/35 text-white backdrop-blur-sm transition-colors duration-150 hover:bg-black/55 focus-visible:outline-2 focus-visible:outline-white"
    >
      <Pencil size={18} aria-hidden="true" />
    </Link>
  );
}
