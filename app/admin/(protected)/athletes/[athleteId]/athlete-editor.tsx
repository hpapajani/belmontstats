"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { AdminSection, btn, field } from "@/components/admin/page-template";
import { EmptyState } from "@/components/admin/empty-state";
import { Banner } from "@/components/admin/banner";
import { undoToast } from "@/components/admin/undo-toast";
import type { AthleteDetail, DuplicateCandidate } from "@/lib/db/athlete-admin";
import { PhotoEditor, type BannerDraft } from "./photo-editor";
import { ProfilePreview } from "./profile-preview";

export interface HistoryLine {
  id: string;
  text: string;
  undone: boolean;
  /** Only the newest, not-yet-undone merge offers an Undo button. */
  canUndo: boolean;
}

/**
 * The whole /admin/athletes/[id] page below the header. The server page loads the data and passes it in;
 * this component owns what the admin is typing. Python analogy: the server page is the function that
 * fetches rows, this is the form that edits a copy of them until Save is pressed.
 */
export function AthleteEditor({
  detail,
  duplicates,
  history,
}: {
  detail: AthleteDetail;
  duplicates: DuplicateCandidate[];
  history: HistoryLine[];
}) {
  const router = useRouter();

  // ---- the copy of the data being edited ----
  const [firstName, setFirstName] = useState(detail.firstName);
  const [lastName, setLastName] = useState(detail.lastName);
  const [classYear, setClassYear] = useState(detail.classYear === null ? "" : String(detail.classYear));
  const [isHidden, setIsHidden] = useState(detail.isHidden);
  const [nicknames, setNicknames] = useState(detail.nicknames);
  const [newNick, setNewNick] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState<BannerDraft | null>(null);
  const [previewMode, setPreviewMode] = useState<"desktop" | "phone">("desktop");

  // ---- "Merge with another athlete" search ----
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<{ athleteId: string; name: string; classYear: number | null }[] | null>(null);

  const dirty =
    firstName !== detail.firstName ||
    lastName !== detail.lastName ||
    classYear !== (detail.classYear === null ? "" : String(detail.classYear)) ||
    isHidden !== detail.isHidden ||
    JSON.stringify(nicknames) !== JSON.stringify(detail.nicknames);

  async function save() {
    setSaving(true);
    setError(null);
    try {
      const response = await fetch(`/api/admin/athletes/${detail.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          firstName,
          lastName,
          ...(classYear.trim() !== "" ? { classYear: Number(classYear) } : {}),
          isHidden,
          nicknames,
        }),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.message ?? "Something went wrong");
      toast("Saved. Name changes apply to every team.");
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong");
    } finally {
      setSaving(false);
    }
  }

  function addNickname() {
    const value = newNick.trim();
    if (!value || nicknames.includes(value)) return;
    setNicknames([...nicknames, value]);
    setNewNick("");
  }

  // Removing a nickname is reversible, so it happens at once with an Undo toast (DESIGN.md "Destructive actions").
  function removeNickname(index: number) {
    const removed = nicknames[index]!;
    setNicknames(nicknames.filter((_, i) => i !== index));
    undoToast(`Removed "${removed}".`, () => setNicknames((current) => [...current.slice(0, index), removed, ...current.slice(index)]));
  }

  async function search() {
    const response = await fetch(`/api/admin/athletes/search?q=${encodeURIComponent(query)}&exclude=${detail.id}`);
    const body = await response.json();
    setResults(response.ok ? body.results : []);
  }

  async function undo(mergeId: string) {
    const response = await fetch(`/api/admin/athletes/merge/${mergeId}/undo`, { method: "POST" });
    const body = await response.json();
    if (!response.ok) {
      toast(body.message ?? "Could not undo that merge");
      return;
    }
    toast("Merge undone. Both athletes are back.");
    router.refresh();
  }

  const fullName = `${firstName} ${lastName}`.trim();

  return (
    <div className="space-y-6">
      {/* The ONE maroon button, per DESIGN.md. It sits in the page header on the server page; here it is repeated at the bottom for long pages. */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="t-label" aria-live="polite">{dirty ? "You have unsaved changes." : "All changes saved."}</p>
        <button type="button" className={`${btn.base} ${btn.primary}`} disabled={!dirty || saving} onClick={() => void save()}>
          {saving ? "Saving…" : "Save changes"}
        </button>
      </div>
      {error ? <Banner variant="danger" title={error} /> : null}
      {history.length > 0 ? (
        <p className="t-body"><a href="#merge-history" className="inline-flex min-h-11 items-center text-link hover:underline">Merge history ({history.length}) and Undo</a></p>
      ) : null}

      <AdminSection title="Profile" note="Name and class year change on every team this athlete is on.">
        <div className="grid gap-3 sm:grid-cols-3">
          <label className="t-label">First name<input className={field} value={firstName} onChange={(e) => setFirstName(e.target.value)} /></label>
          <label className="t-label">Last name<input className={field} value={lastName} onChange={(e) => setLastName(e.target.value)} /></label>
          <label className="t-label">Class year<input className={field} inputMode="numeric" value={classYear} onChange={(e) => setClassYear(e.target.value)} /></label>
        </div>
        <label className="mt-3 flex min-h-11 items-center gap-2">
          <input type="checkbox" className="h-5 w-5 shrink-0" checked={isHidden} onChange={(e) => setIsHidden(e.target.checked)} />
          <span className="t-body">Hide from public site</span>
        </label>
        <p className="t-label">Name never shows on public pages. Stats still count for team totals.</p>
      </AdminSection>

      <AdminSection title="Photos" note="Photos save as soon as you press their own Save or Upload button.">
        <PhotoEditor athleteId={detail.id} avatarUrl={detail.avatarUrl} hasBanner={detail.bannerDesktopUrl !== null} onDraft={setDraft} />
      </AdminSection>

      <AdminSection title="Nicknames" note="Shown under the name on the public profile.">
        {nicknames.length === 0 ? <EmptyState message="No nicknames yet. Add one below." /> : (
          <ul className="mb-3 divide-y divide-line">
            {nicknames.map((n, i) => (
              <li key={n} className="flex items-center justify-between gap-3 py-1">
                <span className="t-body">{n}</span>
                <button type="button" className={`${btn.base} ${btn.quiet}`} aria-label={`Remove nickname ${n}`} onClick={() => removeNickname(i)}>Remove</button>
              </li>
            ))}
          </ul>
        )}
        <div className="flex flex-wrap items-end gap-3">
          <label className="t-label min-w-48 flex-1">New nickname<input className={field} maxLength={30} value={newNick} onChange={(e) => setNewNick(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addNickname(); } }} /></label>
          <button type="button" className={`${btn.base} ${btn.secondary}`} onClick={addNickname}>Add nickname</button>
        </div>
      </AdminSection>

      <AdminSection title="Preview public profile" note="What visitors see. Updates as you type, before you save.">
        <div role="group" aria-label="Preview size" className="mb-3 flex items-center gap-2">
          {(["desktop", "phone"] as const).map((m) => (
            <button key={m} type="button" aria-pressed={previewMode === m} onClick={() => setPreviewMode(m)} className={`${btn.base} ${previewMode === m ? "bg-navy text-white" : btn.secondary}`}>
              {m === "desktop" ? "Desktop" : "Phone"}
            </button>
          ))}
          {dirty || draft ? <span className="rounded-chip bg-warning-bg px-2 text-[13px] text-warning">Showing unsaved changes</span> : null}
        </div>
        <ProfilePreview mode={previewMode} name={fullName} nicknames={nicknames} hidden={isHidden} avatarUrl={detail.avatarUrl} bannerDesktopUrl={detail.bannerDesktopUrl} bannerMobileUrl={detail.bannerMobileUrl} draft={draft} />
      </AdminSection>

      <AdminSection title="Teams and stats">
        {detail.teams.length === 0 ? <EmptyState message="Not on a roster yet. Add them from Rosters." /> : (
          <table className="w-full">
            <thead><tr>{["Team", "Jersey", "Games", "Stat rows"].map((h) => <th key={h} scope="col" className="t-th py-2 pr-3 text-left">{h}</th>)}</tr></thead>
            <tbody>{detail.teams.map((t) => (
              <tr key={t.teamId} className="border-t border-line">
                <td className="t-body py-2 pr-3"><Link className="inline-flex min-h-11 items-center text-link hover:underline" href={`/admin/rosters?teamId=${t.teamId}`}>{t.label}</Link></td>
                <td className="t-body py-2 pr-3">{t.jerseyNumber ?? "—"}</td>
                <td className="t-body py-2 pr-3">{t.gamesWithStats}</td>
                <td className="t-body py-2 pr-3">{t.statRows}</td>
              </tr>))}</tbody>
          </table>
        )}
      </AdminSection>

      <AdminSection title="Possible duplicates" note="Same or near-identical name and class year. Compare before merging; nothing changes until you confirm.">
        {duplicates.length === 0 ? <EmptyState message="None found. We check names within a couple of letters of each other, with the same class year." /> : (
          <ul className="divide-y divide-line">{duplicates.map((d) => (
            <li key={d.athleteId} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 py-3">
              <div className="min-w-0">
                <p className="t-body"><strong>{d.firstName} {d.lastName}</strong>{" "}
                  <span className="rounded-chip bg-raise px-2 text-[13px] text-muted">{d.distance === 0 ? "same name" : `${d.distance} ${d.distance === 1 ? "letter" : "letters"} different`}</span></p>
                <p className="t-label">Class of {d.classYear ?? "?"} · {d.teams.join(", ") || "no team"}</p>
              </div>
              <Link href={`/admin/athletes/${detail.id}/merge?with=${d.athleteId}`} className={`${btn.base} ${btn.secondary} shrink-0 whitespace-nowrap`}>Compare &amp; merge</Link>
            </li>))}</ul>
        )}
        <div className="mt-4 border-t border-line pt-4">
          <p className="t-body font-semibold">Merge with someone else</p>
          <p className="t-label">Search by name when the duplicate isn&apos;t listed above.</p>
          <form className="mt-2 flex flex-wrap items-end gap-3" onSubmit={(e) => { e.preventDefault(); void search(); }}>
            <label className="t-label min-w-48 flex-1">Name<input className={field} value={query} onChange={(e) => setQuery(e.target.value)} /></label>
            <button type="submit" className={`${btn.base} ${btn.secondary}`}>Search</button>
          </form>
          {results ? (results.length === 0 ? <EmptyState message="No other athlete matches that name." /> : (
            <ul className="mt-2 divide-y divide-line">{results.map((r) => (
              <li key={r.athleteId} className="flex items-center justify-between gap-3 py-1">
                <span className="t-body">{r.name} <span className="t-label">class of {r.classYear ?? "?"}</span></span>
                <Link href={`/admin/athletes/${detail.id}/merge?with=${r.athleteId}`} className={`${btn.base} ${btn.secondary}`}>Compare &amp; merge</Link>
              </li>))}</ul>
          )) : null}
        </div>
      </AdminSection>

      {history.length > 0 ? (
        <div id="merge-history"><AdminSection title="Merge history" note="Undo works until this athlete's merged stats are edited.">
          <ul className="divide-y divide-line">{history.map((h) => (
            <li key={h.id} className="flex items-center justify-between gap-3 py-2">
              <span className="t-body">{h.text}{h.undone ? " (undone)" : ""}</span>
              {h.canUndo ? <button type="button" className={`${btn.base} ${btn.secondary}`} onClick={() => void undo(h.id)}>Undo merge</button> : null}
            </li>))}</ul>
        </AdminSection></div>
      ) : null}
    </div>
  );
}
