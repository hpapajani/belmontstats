import { toast } from "sonner";

/** How long the Undo button stays available (plan Q. 11). */
export const UNDO_MS = 6000;

/**
 * Shows "<message>  [Undo]" for 6 seconds. Sonner (the toast library already in
 * the app) puts toasts in a live region, so screen readers announce them, and the
 * Undo button is a real button reachable by keyboard.
 */
export function undoToast(message: string, onUndo: () => void | Promise<void>): void {
  toast(message, {
    duration: UNDO_MS,
    action: { label: "Undo", onClick: () => void onUndo() },
  });
}
