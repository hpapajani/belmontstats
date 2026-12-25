"use client";

/**
 * Zoom and pan for a shot map. Used by the Shots page and by the shot placer.
 *
 * How zooming works: we never scale the picture itself. We change the SVG's "viewBox", the
 * window that decides which part of the drawing is shown. Showing a smaller window = zoomed in.
 * That keeps every line crisp and every proportion exact.
 *
 *   zoom 1x   window = whole field
 *   zoom 2x   window = half as wide and half as tall, centered where you aimed
 *
 * Ways to zoom, all following the approved design:
 *   + and - buttons   0.5x per press up to 5x, the first press aims at the goal
 *   mouse wheel       zooms (a trackpad two-finger scroll pans instead)
 *   trackpad pinch    zooms (the browser sends it as Ctrl + wheel)
 *   two fingers       pinch to zoom and drag to pan, on a phone
 *
 * Button presses and the wheel glide with a strong ease-out curve; pinch and drag stay locked to
 * your fingers (no delay). Presses can interrupt each other without a jump.
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import type { LiveSport } from "@/config/live-actions";
import { FIELD_VIEWBOX, GOAL_POINT } from "./field-art";

export const MAX_ZOOM = 5;

/** What the caller wants to happen for ONE pointer (one finger or the mouse). Two fingers is always pinch. */
export interface OnePointer {
  down?: (e: PointerEvent, svg: SVGSVGElement) => void;
  move?: (e: PointerEvent, dx: number, dy: number, svg: SVGSVGElement) => void;
}

interface View {
  k: number;
  cx: number;
  cy: number;
  target: number | null; // where a running glide is heading, so quick taps stack up
  raf: number;
}

export function useMapZoom(sport: LiveSport, onePointer: RefObject<OnePointer>, listenOnWindow = false) {
  const svgRef = useRef<SVGSVGElement>(null);
  const view = useRef<View>({ k: 1, cx: 0, cy: 0, target: null, raf: 0 });
  const [zoom, setZoom] = useState(1); // for the label, the buttons and the marker size

  /** Applies the view to the SVG right now (the browser needs it immediately for pinch maths). */
  const apply = useCallback(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const [bx, by, bw, bh] = FIELD_VIEWBOX[sport];
    const v = view.current;
    v.k = Math.min(MAX_ZOOM, Math.max(1, v.k));
    const w = bw / v.k;
    const h = bh / v.k;
    if (v.k === 1) {
      v.cx = bx + bw / 2;
      v.cy = by + bh / 2;
    }
    v.cx = Math.min(bx + bw - w / 2, Math.max(bx + w / 2, v.cx)); // never pan past the edge
    v.cy = Math.min(by + bh - h / 2, Math.max(by + h / 2, v.cy));
    svg.setAttribute("viewBox", `${v.cx - w / 2} ${v.cy - h / 2} ${w} ${h}`);
    setZoom(v.k);
  }, [sport]);

  // Start fully zoomed out whenever the sport changes.
  useLayoutEffect(() => {
    view.current = { k: 1, cx: 0, cy: 0, target: null, raf: 0 };
    apply();
  }, [sport, apply]);

  const toField = useCallback((clientX: number, clientY: number) => {
    const svg = svgRef.current!;
    const pt = svg.createSVGPoint();
    pt.x = clientX;
    pt.y = clientY;
    return pt.matrixTransform(svg.getScreenCTM()!.inverse());
  }, []);

  const reduceMotion = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  /** Glide from where the view is now to `to`. Ease-out: fast start, gentle landing. */
  const animateTo = useCallback(
    (to: { k: number; cx: number; cy: number }, ms: number) => {
      const v = view.current;
      cancelAnimationFrame(v.raf);
      v.target = to.k;
      if (reduceMotion() || ms === 0) {
        Object.assign(v, to);
        apply();
        return;
      }
      const from = { k: v.k, cx: v.cx, cy: v.cy };
      const t0 = performance.now();
      const tick = (now: number) => {
        const t = Math.min(1, (now - t0) / ms);
        const e = 1 - Math.pow(1 - t, 4); // quartic ease-out
        v.k = from.k * Math.pow(to.k / from.k, e); // zoom evenly in log space
        v.cx = from.cx + (to.cx - from.cx) * e;
        v.cy = from.cy + (to.cy - from.cy) * e;
        apply();
        if (t < 1) v.raf = requestAnimationFrame(tick);
      };
      v.raf = requestAnimationFrame(tick);
    },
    [apply],
  );

  /** + / - buttons. `focus` aims the first zoom-in (the placer passes the marker); the default is the goal. */
  const step = useCallback(
    (dir: 1 | -1, focus?: { x: number; y: number } | null) => {
      const v = view.current;
      const k0 = v.target ?? v.k;
      const k1 = dir > 0 ? Math.min(MAX_ZOOM, Math.floor(k0 * 2 + 1e-6) / 2 + 0.5) : Math.max(1, Math.ceil(k0 * 2 - 1e-6) / 2 - 0.5);
      const [bx, by, bw, bh] = FIELD_VIEWBOX[sport];
      const aim = focus ?? (k0 === 1 ? { x: GOAL_POINT[sport][0], y: GOAL_POINT[sport][1] } : null);
      const to = k1 === 1 ? { k: 1, cx: bx + bw / 2, cy: by + bh / 2 } : { k: k1, cx: dir > 0 && aim ? aim.x : v.cx, cy: dir > 0 && aim ? aim.y : v.cy };
      animateTo(to, 240);
    },
    [animateTo, sport],
  );

  const panBy = useCallback(
    (dxPx: number, dyPx: number) => {
      const svg = svgRef.current;
      const v = view.current;
      if (!svg || v.k <= 1) return;
      const r = svg.getBoundingClientRect();
      const vb = svg.viewBox.baseVal;
      v.cx -= (dxPx * vb.width) / r.width;
      v.cy -= (dyPx * vb.height) / r.height;
      apply();
    },
    [apply],
  );

  // Pointer, pinch and wheel handling, attached once per map.
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const pointers = new Map<number, { x: number; y: number }>();
    let prev: { d: number; mx: number; my: number } | null = null;
    const info = () => {
      const [a, b] = [...pointers.values()] as [{ x: number; y: number }, { x: number; y: number }];
      return { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2 };
    };
    /** Zoom by `factor`, keeping the field point under (sx, sy) under (toX, toY) afterwards. */
    const zoomAt = (factor: number, sx: number, sy: number, toX = sx, toY = sy) => {
      const v = view.current;
      const before = toField(sx, sy);
      v.k *= factor;
      apply();
      const after = toField(toX, toY);
      v.cx += before.x - after.x;
      v.cy += before.y - after.y;
      apply();
    };

    const onDown = (e: PointerEvent) => {
      cancelAnimationFrame(view.current.raf); // a touch interrupts any glide
      view.current.target = null;
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pointers.size === 2) prev = info();
      else onePointer.current?.down?.(e, svg);
    };
    const onMove = (e: PointerEvent) => {
      const was = pointers.get(e.pointerId);
      if (!was) return; // the mouse is just hovering
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pointers.size === 2 && prev) {
        const now = info();
        zoomAt(Math.pow(now.d / prev.d, 1.6), prev.mx, prev.my, now.mx, now.my); // pinch, a little more sensitive than 1:1
        prev = now;
      } else if (pointers.size === 1) {
        onePointer.current?.move?.(e, e.clientX - was.x, e.clientY - was.y, svg);
      }
    };
    const onUp = (e: PointerEvent) => {
      pointers.delete(e.pointerId);
      prev = null;
    };
    const onWheel = (e: WheelEvent) => {
      const v = view.current;
      const dy = Math.max(-100, Math.min(100, e.deltaY * (e.deltaMode === 1 ? 33 : 1)));
      const zoomed = (v.target ?? v.k) > 1;
      const wheelZoom = (factor: number) => {
        const p = toField(e.clientX, e.clientY);
        const k0 = v.k;
        const k1 = Math.min(MAX_ZOOM, Math.max(1, (v.target ?? v.k) * factor));
        animateTo({ k: k1, cx: p.x - (p.x - v.cx) * (k0 / k1), cy: p.y - (p.y - v.cy) * (k0 / k1) }, 140);
      };
      // A mouse wheel moves in fixed notches; a trackpad two-finger scroll is smooth and can move sideways too.
      // (wheelDeltaY is an old browser property: a mouse notch is a multiple of 120, a trackpad is not.)
      const legacy = (e as WheelEvent & { wheelDeltaY?: number }).wheelDeltaY;
      const mouseWheel = e.deltaMode === 1 || (legacy !== undefined && legacy !== 0 && legacy % 120 === 0 && e.deltaX === 0);
      if (e.shiftKey && zoomed) {
        e.preventDefault();
        panBy(-(e.deltaX || e.deltaY) * 1.3, 0);
      } else if (e.ctrlKey) {
        e.preventDefault(); // trackpad pinch
        wheelZoom(Math.exp(-Math.max(-30, Math.min(30, e.deltaY)) * 0.02));
      } else if (!mouseWheel) {
        if (zoomed) {
          e.preventDefault(); // trackpad two-finger scroll pans in any direction
          panBy(-e.deltaX * 1.3, -e.deltaY * 1.3);
        }
      } else if (dy < 0 || zoomed) {
        e.preventDefault(); // mouse wheel zooms; scrolling down at 1x is left alone so the page can scroll
        wheelZoom(Math.exp(-dy * 0.0026));
      }
    };

    const where: Window | SVGSVGElement = listenOnWindow ? window : svg;
    svg.addEventListener("pointerdown", onDown);
    svg.addEventListener("pointermove", onMove);
    where.addEventListener("pointerup", onUp as EventListener);
    where.addEventListener("pointercancel", onUp as EventListener);
    svg.addEventListener("wheel", onWheel, { passive: false });
    return () => {
      svg.removeEventListener("pointerdown", onDown);
      svg.removeEventListener("pointermove", onMove);
      where.removeEventListener("pointerup", onUp as EventListener);
      where.removeEventListener("pointercancel", onUp as EventListener);
      svg.removeEventListener("wheel", onWheel);
      cancelAnimationFrame(view.current.raf);
    };
  }, [animateTo, apply, listenOnWindow, onePointer, panBy, toField]);

  return {
    svgRef,
    zoom,
    zoomLabel: `${Math.round(zoom * 10) / 10}×`,
    canZoomIn: zoom < MAX_ZOOM - 0.01,
    canZoomOut: zoom > 1.001,
    zoomIn: (focus?: { x: number; y: number } | null) => step(1, focus),
    zoomOut: () => step(-1),
    toField,
    panBy,
  };
}
