"use client";

import { useLayoutEffect, useRef } from "react";

/**
 * One line of text that always fits its box: full size when it fits, otherwise
 * the largest size (never below `min`) at which it does not overflow.
 * The element must be given a width by its parent (e.g. `flex-1 min-w-0`).
 */
export function FitText({
  children,
  max = 16,
  min = 9,
  className = "",
}: {
  children: string;
  /** Font size in px when there is room. */
  max?: number;
  /** Never shrink below this many px. */
  min?: number;
  className?: string;
}) {
  const ref = useRef<HTMLSpanElement>(null);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const fit = () => {
      el.style.fontSize = `${max}px`;
      if (el.clientWidth === 0 || el.scrollWidth <= el.clientWidth) return;
      // text width scales with font size, so start from the ratio, then step down until it fits
      let size = Math.max(min, Math.floor(((max * el.clientWidth) / el.scrollWidth) * 4) / 4);
      el.style.fontSize = `${size}px`;
      while (el.scrollWidth > el.clientWidth && size > min) {
        size = Math.max(min, size - 0.25);
        el.style.fontSize = `${size}px`;
      }
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, [children, max, min]);

  return (
    <span ref={ref} className={`block min-w-0 flex-1 overflow-hidden whitespace-nowrap ${className}`}>
      {children}
    </span>
  );
}
