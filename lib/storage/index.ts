import { del, put } from "@vercel/blob";

/**
 * Thin wrapper over Vercel Blob so the rest of the app never imports the SDK
 * directly (swapping to Supabase Storage later only touches this file).
 * Server-only: needs BLOB_READ_WRITE_TOKEN.
 */

export type ImageKind = "hero" | "team" | "athlete" | "page";

export class StorageNotConfiguredError extends Error {
  constructor() {
    super("BLOB_READ_WRITE_TOKEN is not set; image uploads are unavailable");
    this.name = "StorageNotConfiguredError";
  }
}

function assertConfigured(): void {
  if (!process.env.BLOB_READ_WRITE_TOKEN) throw new StorageNotConfiguredError();
}

/** Uploads an already-encoded WebP and returns its public URL. */
export async function uploadImage(
  kind: ImageKind,
  name: string,
  body: Buffer,
): Promise<string> {
  assertConfigured();
  const safeName = name.replace(/[^a-z0-9._-]/gi, "-").slice(0, 80) || "image";
  const blob = await put(`${kind}/${safeName}.webp`, body, {
    access: "public",
    contentType: "image/webp",
    addRandomSuffix: true,
    cacheControlMaxAge: 60 * 60 * 24 * 365,
  });
  return blob.url;
}

/** True only for URLs served from Vercel Blob (never deletes static /images files). */
export function isBlobUrl(url: string | null | undefined): url is string {
  if (!url) return false;
  try {
    return new URL(url).hostname.endsWith(".public.blob.vercel-storage.com");
  } catch {
    return false;
  }
}

/** Best-effort delete of replaced/removed images; ignores non-Blob (static) URLs. */
export async function deleteImages(urls: ReadonlyArray<string | null | undefined>): Promise<void> {
  const blobUrls = urls.filter(isBlobUrl);
  if (blobUrls.length === 0) return;
  assertConfigured();
  await del(blobUrls);
}
