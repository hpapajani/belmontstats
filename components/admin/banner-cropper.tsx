"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { btn } from "@/components/admin/page-template";
import {
  clampCrop,
  cropToCss,
  cropToWebp,
  frameSize,
  type Crop,
} from "@/lib/ui/crop";

/**
 * ONE photo, cropped TWICE (a wide desktop crop and a phone crop). Shared by every banner editor:
 * athlete banners, team heroes and homepage carousel slides. The parent decides the frame shapes
 * and output sizes (props), picks the file, and sends the finished WebP files to the server.
 * This component only does the cropping screen: crop frame, zoom, two result previews, Save/Cancel.
 *
 * Python analogy: a function `crop_ui(photo, desktop_shape, phone_shape) -> (desktop_webp, phone_webp)`
 * that has a screen instead of a return value; `onSave` is how the answer comes back.
 */

/** A banner being cropped right now (not saved). Used by live previews on the page. */
export interface BannerDraft {
  /** The chosen photo (a temporary browser URL) and its size, plus both crops. */
  src: string;
  width: number;
  height: number;
  desktop: Crop;
  phone: Crop;
}

export interface CropShape {
  /** Frame width divided by frame height (16/5 is wide and short). */
  aspect: number;
  /** Size in pixels of the finished file. */
  size: { width: number; height: number };
}

const START: Crop = { cx: 0.5, cy: 0.5, zoom: 1 };

/** A small box that shows the finished crop. It measures its own width so the picture always fills it. */
function ResultPreview({ label, photo, crop, aspect }: { label: string; photo: HTMLImageElement; crop: Crop; aspect: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(300);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const update = () => setWidth(el.clientWidth || 300);
    update();
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return (
    <div>
      <p className="t-label">{label}</p>
      <div
        ref={ref}
        className="w-full rounded-tile bg-black bg-no-repeat"
        style={{ aspectRatio: aspect, backgroundImage: `url("${photo.src}")`, ...cropToCss(crop, photo.naturalWidth, photo.naturalHeight, aspect, width) }}
      />
    </div>
  );
}

export function BannerCropper({
  photo,
  desktop: desktopShape,
  phone: phoneShape,
  busy,
  saveLabel,
  primary = false,
  onSave,
  onCancel,
  onDraft,
}: {
  photo: HTMLImageElement;
  desktop: CropShape;
  phone: CropShape;
  busy: boolean;
  saveLabel: string;
  /** True when saving is the ONE main action of the screen (maroon button, DESIGN.md). The athlete page already has its own maroon Save. */
  primary?: boolean;
  /** Called with the two finished WebP files. The parent uploads them and throws on failure. */
  onSave: (files: { desktop: Blob; phone: Blob }) => Promise<void>;
  onCancel: () => void;
  /** Optional: tells a live preview on the page what the crop looks like right now. */
  onDraft?: (draft: BannerDraft | null) => void;
}) {
  const [desktop, setDesktop] = useState<Crop>(() => clampCrop(START, photo.naturalWidth, photo.naturalHeight, desktopShape.aspect));
  const [phone, setPhone] = useState<Crop>(() => clampCrop(START, photo.naturalWidth, photo.naturalHeight, phoneShape.aspect));
  const [active, setActive] = useState<"desktop" | "phone">("desktop");
  const [error, setError] = useState<string | null>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const [stageWidth, setStageWidth] = useState(600);
  const drag = useRef<{ x: number; y: number; cx: number; cy: number } | null>(null);

  const aspect = active === "desktop" ? desktopShape.aspect : phoneShape.aspect;
  const crop = active === "desktop" ? desktop : phone;
  const setCrop = active === "desktop" ? setDesktop : setPhone;

  // Keep any live preview on the page up to date, and clear it when this screen closes.
  useEffect(() => {
    onDraft?.({ src: photo.src, width: photo.naturalWidth, height: photo.naturalHeight, desktop, phone });
  }, [photo, desktop, phone, onDraft]);
  useEffect(() => () => onDraft?.(null), [onDraft]);

  // Measure the stage so the frame overlay is drawn at the right size.
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const update = () => setStageWidth(el.clientWidth || 600);
    update();
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const move = useCallback(
    (dx: number, dy: number, from: { cx: number; cy: number }) => {
      const scale = stageWidth / photo.naturalWidth;
      setCrop(clampCrop({ ...crop, cx: from.cx + dx / scale / photo.naturalWidth, cy: from.cy + dy / scale / photo.naturalHeight }, photo.naturalWidth, photo.naturalHeight, aspect));
    },
    [photo, stageWidth, crop, aspect, setCrop],
  );

  async function save() {
    setError(null);
    try {
      const [d, p] = await Promise.all([
        cropToWebp(photo, desktop, desktopShape.aspect, desktopShape.size),
        cropToWebp(photo, phone, phoneShape.aspect, phoneShape.size),
      ]);
      await onSave({ desktop: d, phone: p });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong");
    }
  }

  // Frame overlay position, in the stage's own pixels.
  const s = stageWidth / photo.naturalWidth;
  const [fw, fh] = frameSize(photo.naturalWidth, photo.naturalHeight, aspect, crop.zoom);
  const frame = { left: (crop.cx * photo.naturalWidth - fw / 2) * s, top: (crop.cy * photo.naturalHeight - fh / 2) * s, width: fw * s, height: fh * s };
  const which = active === "desktop" ? "Desktop" : "Phone";

  return (
    <div className="space-y-3">
      <div role="group" aria-label="Which crop to adjust" className="flex gap-2">
        {(["desktop", "phone"] as const).map((w) => (
          <button key={w} type="button" aria-pressed={active === w} onClick={() => setActive(w)} className={`${btn.base} ${active === w ? "bg-navy text-white" : btn.secondary}`}>
            {w === "desktop" ? "Desktop crop" : "Phone crop"}
          </button>
        ))}
      </div>
      <p className="t-label">Drag the white frame (or use the arrow keys) to choose what shows on {active === "desktop" ? "desktop" : "phones"}. Use the slider to zoom.</p>
      <div ref={stageRef} className="relative max-w-2xl touch-none select-none overflow-hidden rounded-tile bg-black">
        {/* eslint-disable-next-line @next/next/no-img-element -- local preview of the chosen file */}
        <img src={photo.src} alt="The chosen photo being cropped" className="block h-auto w-full opacity-50" draggable={false} />
        <div
          role="slider"
          tabIndex={0}
          aria-label={`${which} crop frame. Arrow keys move it.`}
          aria-valuemin={1}
          aria-valuemax={4}
          aria-valuenow={crop.zoom}
          aria-valuetext={`Zoom ${crop.zoom.toFixed(1)}`}
          className="absolute cursor-grab rounded-chip border-[3px] border-white active:cursor-grabbing"
          style={{ ...frame, boxShadow: "0 0 0 9999px rgba(11,18,32,.55)" }}
          onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); drag.current = { x: e.clientX, y: e.clientY, cx: crop.cx, cy: crop.cy }; }}
          onPointerMove={(e) => { if (drag.current) move(e.clientX - drag.current.x, e.clientY - drag.current.y, drag.current); }}
          onPointerUp={() => { drag.current = null; }}
          onKeyDown={(e) => {
            const step = 12; // stage pixels per key press
            const delta: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
            const d = delta[e.key];
            if (!d) return;
            e.preventDefault();
            move(d[0], d[1], crop);
          }}
        />
      </div>
      <label className="t-label block max-w-2xl">
        Zoom
        <input type="range" min={1} max={4} step={0.01} value={crop.zoom} className="block min-h-11 w-full"
          onChange={(e) => setCrop(clampCrop({ ...crop, zoom: Number(e.target.value) }, photo.naturalWidth, photo.naturalHeight, aspect))} />
      </label>

      {/* The two finished results side by side (widths follow the two shapes). */}
      <div className="grid max-w-2xl gap-4 sm:items-end sm:[grid-template-columns:var(--cols)]" style={{ "--cols": `${desktopShape.aspect}fr ${phoneShape.aspect}fr` } as React.CSSProperties}>
        <ResultPreview label="Desktop result" photo={photo} crop={desktop} aspect={desktopShape.aspect} />
        <ResultPreview label="Phone result" photo={photo} crop={phone} aspect={phoneShape.aspect} />
      </div>
      {photo.naturalWidth < 1200 ? <p className="t-label text-warning">This photo is small (under 1200 px wide) and may look soft on large screens.</p> : null}
      <div className="flex gap-2">
        <button type="button" className={`${btn.base} ${primary ? btn.primary : btn.secondary}`} disabled={busy} onClick={() => void save()}>{busy ? "Saving…" : saveLabel}</button>
        <button type="button" className={`${btn.base} ${btn.quiet}`} disabled={busy} onClick={onCancel}>Cancel</button>
      </div>
      {error ? <p role="alert" className="t-body text-danger">{error}</p> : null}
    </div>
  );
}
