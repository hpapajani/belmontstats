"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";

/**
 * Lightweight, privacy-safe telemetry client beacon.
 * Automatically sends page view events on client navigations.
 * Distinguishes public fans from stat crew (/entry/*).
 */
export function TelemetryBeacon() {
  const pathname = usePathname();
  const lastPath = useRef<string | null>(null);

  useEffect(() => {
    if (!pathname) return;

    // Skip tracking for admin and API endpoints
    if (pathname.startsWith("/admin") || pathname.startsWith("/api")) {
      return;
    }

    // Deduplicate repeated executions for the exact same path
    if (lastPath.current === pathname) {
      return;
    }
    lastPath.current = pathname;

    const isCrew = pathname.startsWith("/entry");
    const payload = JSON.stringify({
      path: pathname,
      viewType: isCrew ? "crew" : "fan",
    });

    try {
      if (typeof navigator !== "undefined" && navigator.sendBeacon) {
        const blob = new Blob([payload], { type: "application/json" });
        navigator.sendBeacon("/api/telemetry/view", blob);
      } else {
        fetch("/api/telemetry/view", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: payload,
          keepalive: true,
        }).catch(() => {});
      }
    } catch {
      // Telemetry failures must never disrupt user experience
    }
  }, [pathname]);

  return null;
}
