"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { AdminSection, btn, field } from "@/components/admin/page-template";
import { Banner } from "@/components/admin/banner";
import { EmptyState } from "@/components/admin/empty-state";
import { HeroUploader } from "@/components/admin/hero-uploader";
import { savedToast } from "@/components/admin/saved-toast";
import { UNDO_MS, undoToast } from "@/components/admin/undo-toast";

interface Slide {
  id: string;
  desktopUrl: string;
  altText: string;
}

/** Sends a request and returns the JSON; throws an Error with the server's plain-language message on failure. */
async function request(url: string, init: RequestInit): Promise<void> {
  const response = await fetch(url, init);
  const body = await response.json();
  if (!response.ok) throw new Error(body.message ?? "Something went wrong");
}

function filesToForm(files: { desktop: Blob; phone: Blob }): FormData {
  const form = new FormData();
  form.set("desktop", new File([files.desktop], "desktop.webp", { type: "image/webp" }));
  form.set("mobile", new File([files.phone], "mobile.webp", { type: "image/webp" }));
  return form;
}

/** One slide row: thumbnail, "Slide 2 of 6", optional description, Move up/down, Replace, Remove. */
function SlideRow({ slide, index, total, busy, run }: { slide: Slide; index: number; total: number; busy: boolean; run: (action: () => Promise<void>) => Promise<void> }) {
  const router = useRouter();
  const [alt, setAlt] = useState(slide.altText);
  const n = index + 1;

  async function saveAlt() {
    if (alt.trim() === slide.altText) return;
    await run(async () => {
      await request(`/api/admin/hero-slides/${slide.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "alt", alt }) });
      toast("Description saved.");
    });
  }

  async function remove() {
    // Reversible, so it happens at once with a 6-second Undo (DESIGN.md). The photo file is erased only after the window closes.
    await run(() => request(`/api/admin/hero-slides/${slide.id}`, { method: "DELETE" }));
    let undone = false;
    undoToast(`Slide ${n} removed.`, async () => {
      undone = true;
      try {
        await request(`/api/admin/hero-slides/${slide.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "restore" }) });
        router.refresh();
      } catch (e) {
        toast(e instanceof Error ? e.message : "Could not undo");
      }
    });
    setTimeout(() => {
      if (!undone) void fetch(`/api/admin/hero-slides/${slide.id}?purge=1`, { method: "DELETE" });
    }, UNDO_MS + 500);
  }

  const move = (action: "up" | "down") =>
    run(() => request(`/api/admin/hero-slides/${slide.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action }) }));

  return (
    <li className="space-y-3 py-4">
      <div className="flex flex-wrap items-center gap-3">
        {/* eslint-disable-next-line @next/next/no-img-element -- admin thumbnail */}
        <img src={slide.desktopUrl} alt="" className="h-16 w-40 shrink-0 rounded-tile border border-line object-cover" />
        <p className="t-body min-w-24 font-semibold">Slide {n} of {total}</p>
        <label className="t-label min-w-56 flex-1">
          Describe this photo (optional)
          <input className={field} value={alt} maxLength={200} disabled={busy} onChange={(e) => setAlt(e.target.value)} onBlur={() => void saveAlt()} />
        </label>
      </div>
      <div className="flex flex-wrap items-start gap-2">
        <button type="button" className={`${btn.base} ${btn.secondary}`} disabled={busy || index === 0} aria-label={`Move slide ${n} up`} onClick={() => void move("up")}>Move up</button>
        <button type="button" className={`${btn.base} ${btn.secondary}`} disabled={busy || index === total - 1} aria-label={`Move slide ${n} down`} onClick={() => void move("down")}>Move down</button>
        <HeroUploader
          buttonLabel="Replace photo"
          saveLabel="Save slide"
          disabled={busy}
          onSave={async (files) => {
            await request(`/api/admin/hero-slides/${slide.id}`, { method: "PUT", body: filesToForm(files) });
            savedToast(`Slide ${n} updated.`, "/");
            router.refresh();
          }}
        />
        <button type="button" className={`${btn.base} ${btn.quiet}`} disabled={busy} aria-label={`Remove slide ${n}`} onClick={() => void remove()}>Remove</button>
      </div>
    </li>
  );
}

export function CarouselManager({ slides, maxSlides }: { slides: Slide[]; maxSlides: number }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [newAlt, setNewAlt] = useState("");
  const full = slides.length >= maxSlides;

  /** Runs one change with the page locked, shows any error in a banner, and reloads the list afterwards. */
  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await action();
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong");
      router.refresh(); // a failed move must not leave the screen showing the wrong order
    } finally {
      setBusy(false);
    }
  }

  async function add(files: { desktop: Blob; phone: Blob }) {
    const form = filesToForm(files);
    form.set("alt", newAlt);
    await request("/api/admin/hero-slides", { method: "POST", body: form });
    setNewAlt("");
    savedToast("Slide added.", "/");
    router.refresh();
  }

  return (
    <div className="space-y-6">
      {slides.length === 0 ? (
        <Banner title="No slides. The homepage shows a plain banner.">Add a photo to bring the rotating hero back.</Banner>
      ) : null}
      {error ? <Banner variant="danger" title={error} /> : null}

      <AdminSection title="Add a slide" note="Choose a photo, then crop it once for desktop and once for phones.">
        {full ? (
          <p className="t-body text-muted">The carousel is full ({maxSlides} slides). Remove one to add another.</p>
        ) : (
          <HeroUploader
            buttonLabel="Add slide"
            saveLabel="Save slide"
            disabled={busy}
            onSave={add}
            extra={
              <label className="t-label block max-w-2xl">
                Describe this photo (optional)
                <input className={field} value={newAlt} maxLength={200} onChange={(e) => setNewAlt(e.target.value)} />
              </label>
            }
          />
        )}
      </AdminSection>

      <AdminSection title="Slides" note="Visitors see them in this order, changing every few seconds.">
        {slides.length === 0 ? (
          <EmptyState message="No slides yet." />
        ) : (
          <ul className="divide-y divide-line">
            {slides.map((slide, i) => (
              <SlideRow key={slide.id} slide={slide} index={i} total={slides.length} busy={busy} run={run} />
            ))}
          </ul>
        )}
      </AdminSection>
    </div>
  );
}
