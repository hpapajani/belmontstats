/**
 * Crop maths for the athlete banner editor. Pure functions: no React, no browser needed
 * except cropToWebp(), which uses a <canvas>.
 *
 * ONE photo is cropped TWICE (a wide desktop crop and a phone crop). Each crop is just three numbers:
 *   cx, cy : where the CENTER of the crop frame sits on the photo (0 = left/top edge, 1 = right/bottom edge)
 *   zoom   : 1 = the biggest frame that fits, 2 = a frame half as wide, and so on
 * `aspect` is the frame's width divided by its height (16/5 is wide and short).
 */
export interface Crop {
  cx: number;
  cy: number;
  zoom: number;
}

export const DESKTOP_ASPECT = 16 / 5;
export const PHONE_ASPECT = 2 / 1;
export const AVATAR_ASPECT = 1;
/** Team heroes and homepage carousel slides: wide on desktop, a taller 3:2 frame on phones (those banners are taller). */
export const HERO_DESKTOP_ASPECT = 16 / 5;
export const HERO_PHONE_ASPECT = 3 / 2;

/** Output sizes in pixels (what actually gets uploaded). */
export const DESKTOP_SIZE = { width: 1600, height: 500 } as const;
export const PHONE_SIZE = { width: 1000, height: 500 } as const;
export const AVATAR_SIZE = { width: 400, height: 400 } as const;
export const HERO_DESKTOP_SIZE = { width: 1600, height: 500 } as const;
export const HERO_PHONE_SIZE = { width: 1000, height: 667 } as const;

/** Frame width and height IN PHOTO PIXELS for a crop. */
export function frameSize(photoW: number, photoH: number, aspect: number, zoom: number): [number, number] {
  const width = Math.min(photoW, photoH * aspect) / zoom;
  return [width, width / aspect];
}

/** Returns a copy of the crop moved (if needed) so the frame stays fully inside the photo. */
export function clampCrop(crop: Crop, photoW: number, photoH: number, aspect: number): Crop {
  const zoom = Math.min(Math.max(crop.zoom, 1), 4);
  const [fw, fh] = frameSize(photoW, photoH, aspect, zoom);
  return {
    zoom,
    cx: Math.min(Math.max(crop.cx, fw / 2 / photoW), 1 - fw / 2 / photoW),
    cy: Math.min(Math.max(crop.cy, fh / 2 / photoH), 1 - fh / 2 / photoH),
  };
}

/** CSS background settings that show just the cropped part of a photo inside a box `boxWidth` px wide. */
export function cropToCss(crop: Crop, photoW: number, photoH: number, aspect: number, boxWidth: number) {
  const [fw, fh] = frameSize(photoW, photoH, aspect, crop.zoom);
  const scale = boxWidth / fw; // how much the photo is enlarged to fill the box
  return {
    backgroundSize: `${photoW * scale}px ${photoH * scale}px`,
    backgroundPosition: `${-(crop.cx * photoW - fw / 2) * scale}px ${-(crop.cy * photoH - fh / 2) * scale}px`,
  };
}

/** Loads an image from a URL (object URLs from a file input work too). */
export function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("That file could not be read as a photo"));
    img.src = src;
  });
}

/** Cuts the cropped region out of the photo and returns it as a WebP file (the only format the server accepts). */
export async function cropToWebp(
  img: HTMLImageElement,
  crop: Crop,
  aspect: number,
  out: { width: number; height: number },
): Promise<Blob> {
  const W = img.naturalWidth;
  const H = img.naturalHeight;
  const [fw, fh] = frameSize(W, H, aspect, crop.zoom);
  const canvas = document.createElement("canvas");
  canvas.width = out.width;
  canvas.height = out.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Your browser can't edit photos");
  ctx.drawImage(img, crop.cx * W - fw / 2, crop.cy * H - fh / 2, fw, fh, 0, 0, out.width, out.height);
  return new Promise((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("Could not convert the photo"))), "image/webp", 0.85),
  );
}
