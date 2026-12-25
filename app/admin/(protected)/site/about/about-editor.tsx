"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { btn, field } from "@/components/admin/page-template";
import { Banner } from "@/components/admin/banner";
import { savedToast } from "@/components/admin/saved-toast";
import { parseAbout } from "@/lib/markdown/about-model";
import { AboutBody } from "@/lib/markdown/about-page";
import type { AboutPage } from "@/lib/db/site-content";

/**
 * The About editor: three small fields, a markdown box on the left, and a live preview on the right that uses
 * the exact same drawing code as the public page. Warnings (like a short table row) show under the box.
 */
export function AboutEditor({ initial }: { initial: AboutPage }) {
  const router = useRouter();
  const [saved, setSaved] = useState(initial); // what is in the database right now
  const [title, setTitle] = useState(initial.title);
  const [subtitle, setSubtitle] = useState(initial.subtitle);
  const [versionLabel, setVersionLabel] = useState(initial.versionLabel);
  const [body, setBody] = useState(initial.body);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const dirty = title !== saved.title || subtitle !== saved.subtitle || versionLabel !== saved.versionLabel || body !== saved.body;
  const warnings = useMemo(() => parseAbout(body).warnings, [body]);

  // Ask before closing the tab with unsaved edits.
  useEffect(() => {
    if (!dirty) return;
    const handler = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [dirty]);

  async function save() {
    setSaving(true);
    setError(null);
    try {
      const response = await fetch("/api/admin/site-pages/about", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title, subtitle, versionLabel, body }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message ?? "Something went wrong");
      setSaved({ title: title.trim(), subtitle: subtitle.trim(), versionLabel: versionLabel.trim(), body });
      savedToast("Saved.", "/about");
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong"); // the text stays in the box, nothing is lost
    } finally {
      setSaving(false);
    }
  }

  function discard() {
    setTitle(saved.title);
    setSubtitle(saved.subtitle);
    setVersionLabel(saved.versionLabel);
    setBody(saved.body);
    setError(null);
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="t-label" aria-live="polite">
          {dirty ? <span className="rounded-chip bg-warning-bg px-2 py-1 text-fg">Showing unsaved changes</span> : "All changes saved."}
        </p>
        <div className="flex gap-2">
          <button type="button" className={`${btn.base} ${btn.quiet}`} disabled={!dirty || saving} onClick={discard}>Discard</button>
          <button type="button" className={`${btn.base} ${btn.primary}`} disabled={!dirty || saving} onClick={() => void save()}>{saving ? "Saving…" : "Save changes"}</button>
        </div>
      </div>
      {error ? <Banner variant="danger" title={error} /> : null}

      <div className="grid gap-3 lg:grid-cols-[2fr_2fr_1fr]">
        <label className="t-label">Title<input className={field} value={title} maxLength={120} onChange={(e) => setTitle(e.target.value)} /></label>
        <label className="t-label">Subtitle<input className={field} value={subtitle} maxLength={240} onChange={(e) => setSubtitle(e.target.value)} /></label>
        <label className="t-label">Version label<input className={field} value={versionLabel} maxLength={40} onChange={(e) => setVersionLabel(e.target.value)} /></label>
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <div className="space-y-3">
          <label className="t-label block">
            Markdown
            <textarea
              className={`${field} mt-1 min-h-[28rem] resize-y py-2 font-mono text-[13px] leading-relaxed`}
              value={body}
              spellCheck
              onChange={(e) => setBody(e.target.value)}
            />
          </label>
          {warnings.map((w) => <Banner key={w} title={w} />)}
          <p className="t-label">The community disclaimer is added below automatically.</p>
          <details className="t-body">
            <summary className="min-h-11 cursor-pointer py-2 font-semibold">Help: how tables become cards</summary>
            <ul className="list-disc space-y-1 pl-5 text-muted">
              <li>Every table cell is one card, header row included. A header with 3 columns and nothing under it (the 3x1 case) shows 3 cards in a row.</li>
              <li>Start a cell with <code>**Bold text**</code> to make it the card&apos;s title. The rest of the cell is the card&apos;s text.</li>
              <li>A row with fewer cells than the header, or an empty cell, shows no blank cards: the filled cards share the row equally.</li>
              <li>Text outside tables (headings, paragraphs, lists) sits in one panel. A line with only <code>---</code> starts a new panel.</li>
              <li>Example: <code>| **Title** text | **Title** text | **Title** text |</code> then <code>|---|---|---|</code></li>
              <li>Photos can&apos;t be added here, and raw HTML is shown as plain text.</li>
            </ul>
          </details>
        </div>

        <div>
          <p className="t-label">Live preview (what visitors see)</p>
          <div className="mt-1 grid gap-3.5 rounded-panel border border-dashed border-muted bg-bg p-3">
            <section className="photo-band p-4">
              <h2 className="text-2xl font-bold leading-tight">{title || "Title"}</h2>
              {subtitle ? <p className="mt-1.5 text-[0.9375rem] text-team-2">{subtitle}</p> : null}
              {versionLabel ? <p className="mt-1 text-sm text-team-2">{versionLabel}</p> : null}
            </section>
            {body.trim() === "" ? <p className="t-body text-muted">Nothing yet. The About page will show only the disclaimer.</p> : <AboutBody body={body} />}
          </div>
        </div>
      </div>
    </div>
  );
}
