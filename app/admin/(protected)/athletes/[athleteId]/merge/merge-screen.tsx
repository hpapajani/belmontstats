"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { undoToast } from "@/components/admin/undo-toast";
import { AdminSection, btn, field } from "@/components/admin/page-template";
import { Banner } from "@/components/admin/banner";
import { ConfirmDialog } from "@/components/admin/confirm-dialog";
import type { MergePreview } from "@/lib/db/athlete-merge";

type Choice = "a" | "b" | "sum" | "manual";

/** Turns a column name like "atBats" into "at bats". */
const words = (column: string) => column.replace(/([A-Z])/g, " $1").toLowerCase();
/** "2 goals, 1 assists" style text for one side of a conflict. */
const describe = (values: Record<string, unknown>) =>
  Object.entries(values).map(([k, v]) => `${v} ${words(k)}`).join(", ");

/**
 * Side-by-side comparison, one choice per game where both athletes have stats, and the confirmed merge.
 * "A" = the athlete whose page you came from; "B" = the one you chose to compare. YOU pick which one is kept.
 */
export function MergeScreen({ preview }: { preview: MergePreview }) {
  const router = useRouter();
  const { survivor: a, loser: b } = preview; // names from previewMerge(a, b): here "survivor" just means "first"
  const [keep, setKeep] = useState<"a" | "b">("a");
  const [choices, setChoices] = useState<Record<string, Choice>>(() => Object.fromEntries(preview.conflicts.map((c) => [`${c.table}::${c.key}`, "a" as Choice])));
  const [manual, setManual] = useState<Record<string, Record<string, string>>>({});
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const kept = keep === "a" ? a : b;
  const removed = keep === "a" ? b : a;
  const nameOf = (x: typeof a) => `${x.firstName} ${x.lastName}`;

  /** Builds the request. The server's words are "survivor" (kept) and "loser" (removed), so we translate A/B using `keep`. */
  function buildBody() {
    const resolutions = preview.conflicts.map((c) => {
      const id = `${c.table}::${c.key}`;
      const choice = choices[id]!;
      const aIsKept = keep === "a";
      if (choice === "a") return { table: c.table, key: c.key, choice: aIsKept ? "survivor" : "loser" };
      if (choice === "b") return { table: c.table, key: c.key, choice: aIsKept ? "loser" : "survivor" };
      if (choice === "sum") return { table: c.table, key: c.key, choice: "sum" };
      const values: Record<string, number> = {};
      for (const column of c.columns) values[column] = Number(manual[id]?.[column] ?? (c.survivorValues[column] as number) ?? 0);
      return { table: c.table, key: c.key, choice: "manual", values };
    });
    return { survivorId: kept.id, loserId: removed.id, resolutions };
  }

  async function merge() {
    setBusy(true);
    setError(null);
    try {
      const response = await fetch("/api/admin/athletes/merge", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(buildBody()) });
      const body = await response.json();
      if (!response.ok) throw new Error(body.message ?? "Something went wrong");
      // The success message carries an Undo (DESIGN.md: reversible actions get an Undo toast). It survives the page change.
      undoToast(`Merged ${nameOf(removed)} into ${nameOf(kept)}.`, async () => {
        const undone = await fetch(`/api/admin/athletes/merge/${body.mergeId}/undo`, { method: "POST" });
        toast(undone.ok ? "Merge undone. Both athletes are back." : ((await undone.json()).message ?? "Could not undo that merge"));
        router.refresh();
      });
      router.push(`/admin/athletes/${kept.id}`);
    } catch (e) {
      setConfirming(false);
      setError(e instanceof Error ? e.message : "Something went wrong");
    } finally {
      setBusy(false);
    }
  }

  const rows: [string, (x: typeof a) => string][] = [
    ["Class year", (x) => String(x.classYear ?? "—")],
    ["Teams", (x) => x.teams.join(", ") || "—"],
    ["Games with stats", (x) => String(x.gamesWithStats)],
    ["Stat rows", (x) => String(x.statRows)],
    ["Photos", (x) => (x.avatarUrl || x.bannerDesktopUrl ? "Has photos" : "None")],
    ["Hidden from public site", (x) => (x.isHidden ? "Yes" : "No")],
  ];

  return (
    <div className="space-y-6">
      <Banner title="This moves every stat and roster spot from the athlete you remove onto the athlete you keep.">
        The removed athlete&apos;s old page link will stop working. You can undo the merge afterwards from the kept athlete&apos;s page.
      </Banner>
      {error ? <Banner variant="danger" title={error} /> : null}

      <AdminSection title="Compare" note="Choose which profile to keep. Its name stays; photos and nicknames from the other are added if missing.">
        <table className="w-full">
          <thead>
            <tr>
              <th scope="col" className="w-[30%]"><span className="sr-only">Detail</span></th>
              {(["a", "b"] as const).map((side) => {
                const x = side === "a" ? a : b;
                return (
                  <th key={side} scope="col" className="py-2 pr-3 text-left align-bottom">
                    <p className="t-body font-semibold normal-case">{nameOf(x)}</p>
                    <label className="t-label flex min-h-11 items-center gap-2 normal-case">
                      <input type="radio" name="keep" className="h-5 w-5" checked={keep === side} onChange={() => setKeep(side)} /> Keep this one
                    </label>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {rows.map(([label, read]) => (
              <tr key={label} className="border-t border-line">
                <th scope="row" className="t-label py-2 pr-3 text-left font-normal">{label}</th>
                <td className="t-body py-2 pr-3">{read(a)}</td>
                <td className="t-body py-2 pr-3">{read(b)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {preview.willBeHidden ? <p className="t-label mt-2 text-warning">One of them is hidden, so the merged athlete will be hidden too.</p> : <p className="t-label mt-2">If either athlete is hidden, the merged athlete stays hidden.</p>}
      </AdminSection>

      <AdminSection title="Games where both have stats" note={preview.conflicts.length === 0 ? undefined : `${preview.conflicts.length} to decide`}>
        {preview.conflicts.length === 0 ? (
          <p className="t-body text-muted">None. No game has stats for both athletes, so nothing needs a decision.</p>
        ) : (
          <ul className="divide-y divide-line">
            {preview.conflicts.map((c) => {
              const id = `${c.table}::${c.key}`;
              const choice = choices[id]!;
              const options: { value: Choice; label: string; disabled?: boolean }[] = [
                { value: "a", label: `Keep ${a.firstName} ${a.lastName}'s` },
                { value: "b", label: `Keep ${b.firstName} ${b.lastName}'s` },
                { value: "sum", label: "Add together", disabled: c.kind === "marks" },
                { value: "manual", label: "Enter by hand" },
              ];
              return (
                <li key={id} className="space-y-2 py-4">
                  <p className="t-body font-semibold">{c.gameLabel}{c.eventName ? `, ${c.eventName}` : ""}</p>
                  <dl className="t-label space-y-0.5">
                    <div><dt className="inline font-semibold">{nameOf(a)}: </dt><dd className="inline">{describe(c.survivorValues)}</dd></div>
                    <div><dt className="inline font-semibold">{nameOf(b)}: </dt><dd className="inline">{describe(c.loserValues)}</dd></div>
                  </dl>
                  {/* Four separate choice buttons: 2 per row on a phone, one row on wider screens. */}
                  <div role="radiogroup" aria-label={`Choice for ${c.gameLabel}`} className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
                    {options.map((o) => (
                      <label key={o.value} className={`t-body flex min-h-11 items-center justify-center rounded-ctl border px-3 text-center sm:justify-start ${o.disabled ? "cursor-not-allowed border-line line-through opacity-50" : "cursor-pointer"} ${choice === o.value ? "border-navy bg-navy text-white" : "border-muted bg-panel"} focus-within:outline focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-link`}>
                        <input type="radio" className="sr-only" name={id} value={o.value} disabled={o.disabled} checked={choice === o.value} onChange={() => setChoices({ ...choices, [id]: o.value })} />
                        {choice === o.value ? "\u2713\u00a0" : ""}{o.label}
                      </label>
                    ))}
                  </div>
                  {c.kind === "marks" ? <p className="t-label">Times, places and results can&apos;t be added together.</p> : null}
                  {choice === "manual" ? (
                    <div className="flex flex-wrap gap-3">
                      {c.columns.map((column) => (
                        <label key={column} className="t-label">{words(column)}
                          <input className={`${field} w-28`} inputMode="decimal" value={manual[id]?.[column] ?? String(c.survivorValues[column] ?? 0)} onChange={(e) => setManual({ ...manual, [id]: { ...manual[id], [column]: e.target.value } })} />
                        </label>
                      ))}
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
      </AdminSection>

      <div className="sticky bottom-0 -mx-1 border-t border-line bg-bg px-1 py-2">
        <p className="t-label">{nameOf(removed)} will be removed. {removed.statRows} stat rows and their roster spots move to {nameOf(kept)}.</p>
        <div className="mt-1 flex items-center justify-between gap-3">
          <Link href={`/admin/athletes/${a.id}`} className={`${btn.base} ${btn.quiet}`}>Cancel</Link>
          <button type="button" className={`${btn.base} ${btn.primary}`} onClick={() => setConfirming(true)}>Merge 2 athletes</button>
        </div>
      </div>

      <ConfirmDialog
        open={confirming}
        destructive
        busy={busy}
        title={`Merge ${nameOf(removed)} into ${nameOf(kept)}?`}
        consequence={`${nameOf(removed)}'s profile is removed and its old page link stops working. All of their stats move to ${nameOf(kept)}. You can undo this from ${nameOf(kept)}'s page.`}
        confirmLabel="Merge athletes"
        onConfirm={() => void merge()}
        onCancel={() => setConfirming(false)}
      />
    </div>
  );
}
