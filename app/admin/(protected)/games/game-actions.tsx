"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { CodePanel } from "@/components/admin/code-panel";
import { ConfirmDialog } from "@/components/admin/confirm-dialog";
import { RowMenu, type RowMenuItem } from "@/components/admin/row-menu";
import { btn } from "@/components/admin/page-template";
import { gameFullTitle, gameTitle, gameTitleWithDay } from "@/lib/admin/game-label";
import { GameEditPanel } from "./game-edit-panel";
import type { AdminGameRow } from "./types";

type Confirm = null | "replace" | "turnoff" | "delete";

/** Statuses where a public box score page has something to show. */
const HAS_BOX_SCORE = new Set(["stats_submitted", "corrected", "stats_synced", "final_score_only"]);

/**
 * All the buttons for ONE game row, and the pop-ups they open (crew code panel, edit dialog,
 * confirmations). Every Games list (Today, Needs attention, Upcoming, All games) uses this one
 * component, so a code change or delete behaves identically everywhere.
 *
 * "Refresh the row after any code change" = `router.refresh()`, which re-reads the page's data
 * from the server so the badge shows the new state.
 */
export function GameActions({ game, showBoxScore = false }: { game: AdminGameRow; showBoxScore?: boolean }) {
  const router = useRouter();
  const [editOpen, setEditOpen] = useState(false);
  const [codeOpen, setCodeOpen] = useState(false);
  const [shownPin, setShownPin] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<Confirm>(null);
  const [busy, setBusy] = useState(false);

  const named = gameTitleWithDay(game);

  /** POST helper: returns the parsed body or throws with the server's plain-language message. */
  async function post(url: string, method = "POST") {
    const res = await fetch(url, { method });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(body.message ?? "Something went wrong");
    return body;
  }

  async function getCode() {
    try {
      const body = await post(`/api/admin/games/${game.gameId}/code`);
      setShownPin(body.newPin);
      setCodeOpen(true);
      toast.success("Crew code issued");
      router.refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not issue a code");
    }
  }

  function showCode() {
    setShownPin(null); // the panel asks the server for it
    setCodeOpen(true);
  }

  async function replaceCode() {
    setBusy(true);
    try {
      const body = await post(`/api/admin/games/${game.gameId}/revoke-pin`);
      setConfirm(null);
      setShownPin(body.newPin);
      setCodeOpen(true);
      toast.success("Code replaced. The old code no longer works.");
      router.refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not replace the code");
    } finally {
      setBusy(false);
    }
  }

  async function turnOffCode() {
    setBusy(true);
    try {
      await post(`/api/admin/games/${game.gameId}/revoke`);
      setConfirm(null);
      toast.success("Crew code turned off");
      router.refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not turn off the code");
    } finally {
      setBusy(false);
    }
  }

  async function deleteGame() {
    setBusy(true);
    try {
      await post(`/api/admin/games/${game.gameId}`, "DELETE");
      setConfirm(null);
      setEditOpen(false);
      // A row that disappears says why.
      toast.success(`Deleted ${named}. It no longer shows on the site.`);
      router.refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not delete the game");
    } finally {
      setBusy(false);
    }
  }

  const code = game.codeState;
  const menu: RowMenuItem[] = [
    { label: "Edit details", onSelect: () => setEditOpen(true) },
    { label: "Edit stats", href: `/entry/${game.gameId}` },
  ];
  if (code === "none") menu.push({ label: "Get crew code", onSelect: getCode });
  if (code === "issued" || code === "revoked") menu.push({ label: "Replace code", onSelect: () => setConfirm("replace") });
  if (code === "issued") menu.push({ label: "Turn off code", onSelect: () => setConfirm("turnoff") });
  menu.push({ label: "Delete game", onSelect: () => setConfirm("delete"), danger: true });

  const canShowBoxScore = showBoxScore || HAS_BOX_SCORE.has(game.gameStatus);

  return (
    <div className="flex flex-wrap items-center gap-2">
      {code === "none" && (
        <button type="button" onClick={getCode} className={`${btn.base} ${btn.secondary}`}>
          Get crew code
        </button>
      )}
      {code === "issued" && (
        <button type="button" onClick={showCode} className={`${btn.base} ${btn.secondary}`}>
          Show code
        </button>
      )}
      <button type="button" onClick={() => setEditOpen(true)} className={`${btn.base} ${btn.quiet}`} aria-label={`Edit ${gameTitle(game)}`}>
        Edit
      </button>
      {canShowBoxScore && (
        <a href={`/box-score/${game.gameId}`} target="_blank" rel="noopener noreferrer" className={`${btn.base} ${btn.quiet}`}>
          Box score ↗<span className="sr-only"> (opens in a new tab)</span>
        </a>
      )}
      <RowMenu label={`More actions for ${gameTitle(game)}`} items={menu} />

      <GameEditPanel
        game={game}
        open={editOpen}
        onClose={() => setEditOpen(false)}
        onGetCode={getCode}
        onShowCode={showCode}
        onReplaceCode={() => setConfirm("replace")}
        onTurnOffCode={() => setConfirm("turnoff")}
        onDelete={() => setConfirm("delete")}
      />

      <CodePanel
        open={codeOpen}
        game={game}
        title={`Crew code · ${gameFullTitle(game)}`}
        pin={shownPin}
        onClose={() => setCodeOpen(false)}
        onReplace={() => {
          setCodeOpen(false);
          setConfirm("replace");
        }}
      />

      <ConfirmDialog
        open={confirm === "replace"}
        title={`Replace the crew code for ${named}?`}
        consequence="The old code stops working at once. A crew that already has it will need the new one."
        confirmLabel="Replace code"
        busy={busy}
        onCancel={() => setConfirm(null)}
        onConfirm={replaceCode}
      />
      <ConfirmDialog
        open={confirm === "turnoff"}
        title={`Turn off the crew code for ${named}?`}
        consequence="The crew will not be able to enter stats until you replace the code. Admins can still edit."
        confirmLabel="Turn off code"
        destructive
        busy={busy}
        onCancel={() => setConfirm(null)}
        onConfirm={turnOffCode}
      />
      <ConfirmDialog
        open={confirm === "delete"}
        title={`Delete ${named}?`}
        consequence="It disappears from the admin list and the public site. The recorded history is kept."
        confirmLabel="Delete game"
        destructive
        busy={busy}
        onCancel={() => setConfirm(null)}
        onConfirm={deleteGame}
      />
    </div>
  );
}
