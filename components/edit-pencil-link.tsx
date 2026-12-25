"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Pencil } from "lucide-react";

/**
 * A pencil in the corner of a public page, shown ONLY to a logged-in admin; it links to that page's admin editor.
 * Same idea as EditAthleteButton: the public page is cached and shared by everyone, so it always renders WITHOUT
 * the pencil, and this small piece of browser code asks /api/admin/session-status "am I an admin?" afterwards.
 * Hiding the pencil is only a convenience: every editor page and API checks the admin login on the SERVER.
 * The parent must be `position: relative` (the pencil is placed in its top-right corner).
 */
export function EditPencilLink({ href, label }: { href: string; label: string }) {
  const [isAdmin, setIsAdmin] = useState<boolean | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/admin/session-status")
      .then((res) => res.json() as Promise<{ isAdmin?: boolean }>)
      .then((body) => {
        if (!cancelled) setIsAdmin(body.isAdmin === true);
      })
      .catch(() => {
        if (!cancelled) setIsAdmin(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  if (!isAdmin) return null;

  return (
    <Link
      href={href}
      aria-label={label}
      title={label}
      // 44px tap target. The frosted-dark circle stays readable on any photo.
      className="absolute top-2 right-2 z-30 flex h-11 w-11 items-center justify-center rounded-full bg-black/35 text-white backdrop-blur-sm transition-colors duration-150 hover:bg-black/55 focus-visible:outline-2 focus-visible:outline-white"
    >
      <Pencil size={18} aria-hidden="true" />
    </Link>
  );
}
