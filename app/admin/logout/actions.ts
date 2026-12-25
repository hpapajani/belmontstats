"use server";

import { redirect } from "next/navigation";
import { destroyAdminSession } from "@/lib/auth/admin-session";

/**
 * 003-v3-roadmap/admin-panel-ux FR-010 (contracts/admin-nav-logout.md):
 * wires the already-existing destroyAdminSession() to a UI action — no
 * new session-handling logic. Mirrors login/actions.ts's "use server" shape.
 */
export async function logoutAction(): Promise<void> {
  await destroyAdminSession();
  redirect("/admin/login");
}
