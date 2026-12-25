"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { btn } from "@/components/admin/page-template";
import { BannerCropper, type BannerDraft } from "@/components/admin/banner-cropper";
import { AVATAR_ASPECT, AVATAR_SIZE, DESKTOP_ASPECT, DESKTOP_SIZE, PHONE_ASPECT, PHONE_SIZE, clampCrop, cropToWebp, loadImage } from "@/lib/ui/crop";

// Other files import this type from here, so keep it available under the old name.
export type { BannerDraft };

/**
 * The "Photos" section: one avatar upload, and ONE banner photo cropped twice
 * (a wide desktop crop and a phone crop). Cropping happens in the browser on a <canvas>;
 * only the finished small WebP files are sent to the server. The crop screen itself is the shared
 * BannerCropper (also used by team heroes and the homepage carousel).
 *
 * `onDraft` tells the page's live profile preview what the banner will look like before saving.
 */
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
  const [photo, setPhoto] = useState<HTMLImageElement | null>(null);

  async function chooseBanner(file: File | undefined) {
    if (!file) return;
    setError(null);
    try {
      setPhoto(await loadImage(URL.createObjectURL(file)));
    } catch (e) {
      setError(e instanceof Error ? e.message : "That file could not be read as a photo");
    }
  }

  async function saveBanner(files: { desktop: Blob; phone: Blob }) {
    setBusy(true);
    try {
      const form = new FormData();
      form.set("kind", "banner");
      form.set("desktop", new File([files.desktop], "desktop.webp", { type: "image/webp" }));
      form.set("mobile", new File([files.phone], "mobile.webp", { type: "image/webp" }));
      await send(form);
      setPhoto(null);
      toast("Banner saved.");
      router.refresh();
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
      form.set("avatar", new File([await cropToWebp(img, clampCrop({ cx: 0.5, cy: 0.5, zoom: 1 }, img.naturalWidth, img.naturalHeight, AVATAR_ASPECT), AVATAR_ASPECT, AVATAR_SIZE)], "avatar.webp", { type: "image/webp" }));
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
        {photo ? (
          <BannerCropper
            photo={photo}
            desktop={{ aspect: DESKTOP_ASPECT, size: DESKTOP_SIZE }}
            phone={{ aspect: PHONE_ASPECT, size: PHONE_SIZE }}
            busy={busy}
            saveLabel="Save banner"
            onSave={saveBanner}
            onCancel={() => setPhoto(null)}
            onDraft={onDraft}
          />
        ) : null}
      </div>
      {error ? <p role="alert" className="t-body text-danger">{error}</p> : null}
    </div>
  );
}
