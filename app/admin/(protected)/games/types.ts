// Shared shapes for the Games page. The row type lives next to the queries; this file re-exports it
// (type-only, so no server code is pulled into the browser bundle).
export type { AdminGameRow, CodeState } from "@/lib/db/admin-games";

export interface TeamOption {
  teamId: string;
  label: string;
}
