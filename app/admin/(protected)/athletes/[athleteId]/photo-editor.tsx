"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { btn } from "@/components/admin/page-template";
import {
  AVATAR_ASPECT,
  AVATAR_SIZE,
  DESKTOP_ASPECT,
  DESKTOP_SIZE,
  PHONE_ASPECT,
  PHONE_SIZE,
  clampCrop,
  cropToCss,
  cropToWebp,
  frameSize,
  loadImage,
  type Crop,
} from "@/lib/ui/crop";

/**
 * The "Photos" section: one avatar upload, and ONE banner photo cropped twice
 * (a wide desktop crop and a phone crop). Cropping happens in the browser on a <canvas>;
 * only the finished small WebP files are sent to the server.
 *
 * `onDraft` tells the page's live profile preview what the banner will look like before saving.
 */
export interface BannerDraft {
  /** The uploaded photo (a temporary browser URL) and its size, plus both crops. */
  src: string;
  width: number;
  height: number;
  desktop: Crop;
  phone: Crop;
}

const START: Crop = { cx: 0.5, cy: 0.5, zoom: 1 };

export function PhotoEditor({
  athleteId,
  avatarUrl,
  hasBanner,
  onDraft,
}: {
  athleteId: string;
  avatarUrl: string | null;
  hasBanner: boolean;
  onDraft: (draft: BannerDraft | null) => void;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // ---- banner draft state ----
  const [photo, setPhoto] = useState<HTMLImageElement | null>(null);
  const [desktop, setDesktop] = useState<Crop>(START);
  const [phone, setPhone] = useState<Crop>(START);
  const [active, setActive] = useState<"desktop" | "phone">("desktop");
  const stageRef = useRef<HTMLDivElement>(null);
  const [stageWidth, setStageWidth] = useState(600);
  const drag = useRef<{ x: number; y: number; cx: number; cy: number } | null>(null);

  const aspect = active === "desktop" ? DESKTOP_ASPECT : PHONE_ASPECT;
  const crop = active === "desktop" ? desktop : phone;
  const setCrop = active === "desktop" ? setDesktop : setPhone;

  // Keep the preview in the page above up to date.
  useEffect(() => {
    onDraft(photo ? { src: photo.src, width: photo.naturalWidth, height: photo.naturalHeight, desktop, phone } : null);
  }, [photo, desktop, phone, onDraft]);

  // Measure the stage so the frame overlay is drawn at the right size.
  useEffect(() => {
    if (!stageRef.current) return;
    const el = stageRef.current;
    const update = () => setStageWidth(el.clientWidth || 600);
    update();
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, [photo]);

  async function chooseBanner(file: File | undefined) {
    if (!file) return;
    setError(null);
    try {
      const img = await loadImage(URL.createObjectURL(file));
      setPhoto(img);
      setDesktop(clampCrop(START, img.naturalWidth, img.naturalHeight, DESKTOP_ASPECT));
      setPhone(clampCrop(START, img.naturalWidth, img.naturalHeight, PHONE_ASPECT));
    } catch (e) {
      setError(e instanceof Error ? e.message : "That file could not be read as a photo");
    }
  }

  const move = useCallback(
    (dx: number, dy: number, from: { cx: number; cy: number }) => {
      if (!photo) return;
      const scale = stageWidth / photo.naturalWidth;
      setCrop(clampCrop({ ...crop, cx: from.cx + dx / scale / photo.naturalWidth, cy: from.cy + dy / scale / photo.naturalHeight }, photo.naturalWidth, photo.naturalHeight, aspect));
    },
    [photo, stageWidth, crop, aspect, setCrop],
  );

  async function saveBanner() {
    if (!photo) return;
    setBusy(true);
    setError(null);
    try {
      const form = new FormData();
      form.set("kind", "banner");
      form.set("desktop", new File([await cropToWebp(photo, desktop, DESKTOP_ASPECT, DESKTOP_SIZE)], "desktop.webp", { type: "image/webp" }));
      form.set("mobile", new File([await cropToWebp(photo, phone, PHONE_ASPECT, PHONE_SIZE)], "mobile.webp", { type: "image/webp" }));
      await send(form);
      setPhoto(null);
      toast("Banner saved.");
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong");
    } finally {
      setBusy(false);
    }
  }

  async function chooseAvatar(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    setError(null);
    try {
      const img = await loadImage(URL.createObjectURL(file));
      // Square crop from the middle of the photo, as large as fits.
      const form = new FormData();
      form.set("kind", "avatar");
      form.set("avatar", new File([await cropToWebp(img, clampCrop(START, img.naturalWidth, img.naturalHeight, AVATAR_ASPECT), AVATAR_ASPECT, AVATAR_SIZE)], "avatar.webp", { type: "image/webp" }));
      await send(form);
      toast("Avatar saved.");
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong");
    } finally {
      setBusy(false);
    }
  }

  async function send(form: FormData) {
    const response = await fetch(`/api/admin/athletes/${athleteId}/photos`, { method: "POST", body: form });
    const body = await response.json();
    if (!response.ok) throw new Error(body.message ?? "Something went wrong");
  }

  async function remove(kind: "avatar" | "banner") {
    setBusy(true);
    setError(null);
    try {
      const response = await fetch(`/api/admin/athletes/${athleteId}/photos?kind=${kind}`, { method: "DELETE" });
      if (!response.ok) throw new Error((await response.json()).message ?? "Something went wrong");
      toast(kind === "avatar" ? "Avatar removed." : "Banner removed.");
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong");
    } finally {
      setBusy(false);
    }
  }

  // Frame overlay position, in the stage's own pixels.
  let frame: { left: number; top: number; width: number; height: number } | null = null;
  if (photo) {
    const s = stageWidth / photo.naturalWidth;
    const [fw, fh] = frameSize(photo.naturalWidth, photo.naturalHeight, aspect, crop.zoom);
    frame = { left: (crop.cx * photo.naturalWidth - fw / 2) * s, top: (crop.cy * photo.naturalHeight - fh / 2) * s, width: fw * s, height: fh * s };
  }

  return (
    <div className="space-y-5">
      {/* ---- Avatar ---- */}
      <div className="flex flex-wrap items-center gap-4 rounded-tile bg-raise p-3">
        {/* eslint-disable-next-line @next/next/no-img-element -- admin preview of a user-uploaded file */}
        {avatarUrl ? <img src={avatarUrl} alt="Current avatar" className="h-14 w-14 rounded-full border-2 border-line object-cover" /> : <span className="grid h-14 w-14 place-items-center rounded-full bg-track text-muted" aria-hidden="true">—</span>}
        <div className="min-w-48 flex-1">
          <p className="t-body font-semibold">Avatar</p>
          <p className="t-label">Square, centered automatically. {avatarUrl ? "Uploading replaces it." : "Currently the silhouette."}</p>
        </div>
        <label className={`${btn.base} ${btn.secondary} cursor-pointer`}>
          {avatarUrl ? "Replace avatar" : "Upload avatar"}
          <input type="file" accept="image/*" className="sr-only" disabled={busy} onChange={(e) => void chooseAvatar(e.target.files?.[0])} />
        </label>
        {avatarUrl ? <button type="button" className={`${btn.base} ${btn.quiet}`} disabled={busy} onClick={() => void remove("avatar")}>Remove</button> : null}
      </div>

      {/* ---- Banner: one photo, two crops ---- */}
      <div className="space-y-3 rounded-tile bg-raise p-3">
        <div className="flex flex-wrap items-center gap-3">
          <div className="min-w-48 flex-1">
            <p className="t-body font-semibold">Banner photo</p>
            <p className="t-label">Upload one wide photo, then crop it twice: once for desktop, once for phones. {hasBanner ? "A banner is set; uploading replaces both crops." : "No banner yet: the site's default blue-to-maroon banner shows."}</p>
          </div>
          <label className={`${btn.base} ${btn.secondary} cursor-pointer`}>
            {hasBanner ? "Replace banner photo" : "Upload banner photo"}
            <input type="file" accept="image/*" className="sr-only" disabled={busy} onChange={(e) => void chooseBanner(e.target.files?.[0])} />
          </label>
          {hasBanner && !photo ? <button type="button" className={`${btn.base} ${btn.quiet}`} disabled={busy} onClick={() => void remove("banner")}>Remove banner</button> : null}
        </div>

        {photo && frame ? (
          <div className="space-y-3">
            <div role="group" aria-label="Which crop to adjust" className="flex gap-2">
              {(["desktop", "phone"] as const).map((which) => (
                <button key={which} type="button" aria-pressed={active === which} onClick={() => setActive(which)}
                  className={`${btn.base} ${active === which ? "bg-navy text-white" : btn.secondary}`}>
                  {which === "desktop" ? "Desktop crop" : "Phone crop"}
                </button>
              ))}
            </div>
            <p className="t-label">Drag the white frame (or use the arrow keys) to choose what shows on {active === "desktop" ? "desktop" : "phones"}. Use the slider to zoom.</p>
            <div ref={stageRef} className="relative max-w-2xl touch-none select-none overflow-hidden rounded-tile bg-black">
              {/* eslint-disable-next-line @next/next/no-img-element -- local preview of the chosen file */}
              <img src={photo.src} alt="The chosen banner photo being cropped" className="block h-auto w-full opacity-50" draggable={false} />
              <div
                role="slider"
                tabIndex={0}
                aria-label={`${active === "desktop" ? "Desktop" : "Phone"} crop frame. Arrow keys move it.`}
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
                onChange={(e) => photo && setCrop(clampCrop({ ...crop, zoom: Number(e.target.value) }, photo.naturalWidth, photo.naturalHeight, aspect))} />
            </label>

            {/* The two finished results side by side. */}
            <div className="grid max-w-2xl gap-4 sm:grid-cols-[2fr_1fr] sm:items-end">
              {([["Desktop result", desktop, DESKTOP_ASPECT], ["Phone result", phone, PHONE_ASPECT]] as const).map(([label, c, a]) => (
                <div key={label}>
                  <p className="t-label">{label}</p>
                  <div className="w-full rounded-tile bg-black bg-no-repeat" style={{ aspectRatio: a, backgroundImage: `url("${photo.src}")`, ...cropToCss(c, photo.naturalWidth, photo.naturalHeight, a, label === "Desktop result" ? Math.min(stageWidth, 600) * 0.66 : Math.min(stageWidth, 600) * 0.33) }} />
                </div>
              ))}
            </div>
            {photo.naturalWidth < 1200 ? <p className="t-label text-warning">This photo is small (under 1200 px wide) and may look soft on large screens.</p> : null}
            <div className="flex gap-2">
              <button type="button" className={`${btn.base} ${btn.secondary}`} disabled={busy} onClick={() => void saveBanner()}>{busy ? "Saving…" : "Save banner"}</button>
              <button type="button" className={`${btn.base} ${btn.quiet}`} disabled={busy} onClick={() => setPhoto(null)}>Cancel</button>
            </div>
          </div>
        ) : null}
      </div>
      {error ? <p role="alert" className="t-body text-danger">{error}</p> : null}
    </div>
  );
}
