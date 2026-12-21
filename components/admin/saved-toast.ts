import { toast } from "sonner";

/**
 * "Saved. [View on site]" toast. After Save you stay in the editor (design review Q. 9); the button opens
 * the public page in a new tab so you can check the result without losing your place.
 */
export function savedToast(message: string, publicPath: string): void {
  toast(message, {
    action: { label: "View on site", onClick: () => window.open(publicPath, "_blank", "noopener") },
  });
}
