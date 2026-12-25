"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { AdminSection, btn } from "@/components/admin/page-template";
import { ConfirmDialog } from "@/components/admin/confirm-dialog";
import { HeroUploader } from "@/components/admin/hero-uploader";
import { savedToast } from "@/components/admin/saved-toast";
import { HERO_DESKTOP_ASPECT, HERO_PHONE_ASPECT } from "@/lib/ui/crop";

/**
 * The team hero editor (client side). The ONLY place the "Not set. Showing the 2025 background" status appears
 * (the public pages never show it). Reads like: status line, preview of what visitors see, then actions.
 */
export function HeroEditor({
  teamId,
  teamName,
  seasonLabel,
  status,
  hasOwn,
  otherSeasonsWithHero,
  otherSeasons,
  desktopUrl,
  mobileUrl,
}: {
  teamId: string;
  teamName: string;
  seasonLabel: string;
  status: string;
  hasOwn: boolean;
  otherSeasonsWithHero: number;
  otherSeasons: number;
  desktopUrl: string;
  mobileUrl: string;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<"remove" | "all" | null>(null);

  async function upload(files: { desktop: Blob; phone: Blob }) {
    const form = new FormData();
    form.set("desktop", new File([files.desktop], "desktop.webp", { type: "image/webp" }));
    form.set("mobile", new File([files.phone], "mobile.webp", { type: "image/webp" }));
    const response = await fetch(`/api/admin/teams/${teamId}/hero`, { method: "POST", body: form });
    const body = await response.json();
    if (!response.ok) throw new Error(body.message ?? "Something went wrong"); // shown under the crop screen
    savedToast("Hero saved.", `/team/${teamId}`);
    router.refresh();
  }

  async function call(url: string, init: RequestInit, done: (body: { changed?: number }) => void) {
    setBusy(true);
    setError(null);
    try {
      const response = await fetch(url, init);
      const body = await response.json();
      if (!response.ok) throw new Error(body.message ?? "Something went wrong");
      done(body);
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong");
    } finally {
      setBusy(false);
      setConfirm(null);
    }
  }

  return (
    <div className="space-y-6">
      <p className="t-body" aria-live="polite"><strong>{status}</strong></p>

      <AdminSection title="What visitors see" note="Phones get the taller crop. Both come from the same photo.">
        <div className="grid gap-4 sm:grid-cols-[3.2fr_1.5fr] sm:items-end">
          <div>
            <p className="t-label">Desktop</p>
            <div className="photo-band" style={{ aspectRatio: HERO_DESKTOP_ASPECT, backgroundImage: `url('${desktopUrl}')`, backgroundSize: "cover", backgroundPosition: "center" }} role="img" aria-label={`${teamName} desktop hero`} />
          </div>
          <div>
            <p className="t-label">Phone</p>
            <div className="photo-band" style={{ aspectRatio: HERO_PHONE_ASPECT, backgroundImage: `url('${mobileUrl}')`, backgroundSize: "cover", backgroundPosition: "center" }} role="img" aria-label={`${teamName} phone hero`} />
          </div>
        </div>
      </AdminSection>

      <AdminSection title="Photo" note={`Applies to ${seasonLabel} only. Other seasons keep their own, or borrow the nearest one.`}>
        <div className="flex flex-wrap items-start gap-3">
          <HeroUploader
            buttonLabel={hasOwn ? "Replace photo" : "Upload photo"}
            saveLabel="Save hero"
            disabled={busy}
            onSave={upload}
          />
          {hasOwn && otherSeasons > 0 ? (
            <button type="button" className={`${btn.base} ${btn.secondary}`} disabled={busy} onClick={() => setConfirm("all")}>Use this for all seasons</button>
          ) : null}
          {hasOwn ? <button type="button" className={`${btn.base} ${btn.quiet}`} disabled={busy} onClick={() => setConfirm("remove")}>Remove hero</button> : null}
        </div>
        {error ? <p role="alert" className="t-body mt-3 text-danger">{error}</p> : null}
      </AdminSection>

      <ConfirmDialog
        open={confirm === "remove"}
        title={`Remove the ${teamName} ${seasonLabel} hero?`}
        consequence="The photo file is deleted. This season will borrow the nearest other season's hero, or the default background."
        confirmLabel="Remove hero"
        destructive
        busy={busy}
        onCancel={() => setConfirm(null)}
        onConfirm={() => void call(`/api/admin/teams/${teamId}/hero`, { method: "DELETE" }, () => toast("Hero removed."))}
      />
      <ConfirmDialog
        open={confirm === "all"}
        title={`Use the ${seasonLabel} hero for every ${teamName} season?`}
        consequence={otherSeasonsWithHero > 0
          ? `This replaces the hero already set on ${otherSeasonsWithHero} other season${otherSeasonsWithHero === 1 ? "" : "s"}. Their old photos are deleted.`
          : `${otherSeasons} other season${otherSeasons === 1 ? "" : "s"} will show this photo instead of borrowing one.`}
        confirmLabel="Use for all seasons"
        busy={busy}
        onCancel={() => setConfirm(null)}
        onConfirm={() => void call(`/api/admin/teams/${teamId}/hero/apply-all`, { method: "POST" }, (b) => toast(`Hero applied to ${b.changed ?? 0} other season${b.changed === 1 ? "" : "s"}.`))}
      />
    </div>
  );
}
