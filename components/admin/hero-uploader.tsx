"use client";

import { useState, type ReactNode } from "react";
import { btn } from "@/components/admin/page-template";
import { BannerCropper } from "@/components/admin/banner-cropper";
import { HERO_DESKTOP_ASPECT, HERO_DESKTOP_SIZE, HERO_PHONE_ASPECT, HERO_PHONE_SIZE, loadImage } from "@/lib/ui/crop";

/**
 * "Choose a photo, crop it for desktop and for phones, save." Used by the team hero editor and the
 * homepage carousel (add a slide, replace a slide). The crop shapes are the hero shapes (16:5 and 3:2).
 *
 * `onSave` gets the two finished WebP files and uploads them. If it throws, the message is shown under the
 * crop screen and the photo stays open so nothing is lost.
 * `extra` lets a screen add its own field to the crop screen (for example the slide's description).
 */
export function HeroUploader({
  buttonLabel,
  saveLabel,
  disabled = false,
  extra,
  onSave,
}: {
  buttonLabel: string;
  saveLabel: string;
  disabled?: boolean;
  extra?: ReactNode;
  onSave: (files: { desktop: Blob; phone: Blob }) => Promise<void>;
}) {
  const [photo, setPhoto] = useState<HTMLImageElement | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function choose(file: File | undefined) {
    if (!file) return;
    setError(null);
    try {
      setPhoto(await loadImage(URL.createObjectURL(file)));
    } catch (e) {
      setError(e instanceof Error ? e.message : "That file could not be read as a photo");
    }
  }

  async function save(files: { desktop: Blob; phone: Blob }) {
    setSaving(true);
    try {
      await onSave(files);
      setPhoto(null);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-3">
      {photo ? (
        <>
          {extra}
          <BannerCropper
            photo={photo}
            desktop={{ aspect: HERO_DESKTOP_ASPECT, size: HERO_DESKTOP_SIZE }}
            phone={{ aspect: HERO_PHONE_ASPECT, size: HERO_PHONE_SIZE }}
            busy={saving}
            saveLabel={saveLabel}
            primary
            onSave={save}
            onCancel={() => setPhoto(null)}
          />
        </>
      ) : (
        <label className={`${btn.base} ${btn.secondary} cursor-pointer ${disabled ? "pointer-events-none opacity-50" : ""}`}>
          {buttonLabel}
          <input
            type="file"
            accept="image/*"
            className="sr-only"
            disabled={disabled}
            onChange={(e) => {
              void choose(e.target.files?.[0]);
              e.target.value = ""; // so choosing the same file again still fires
            }}
          />
        </label>
      )}
      {!photo && error ? <p role="alert" className="t-body text-danger">{error}</p> : null}
    </div>
  );
}
