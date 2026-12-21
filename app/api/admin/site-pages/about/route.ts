import { NextRequest, NextResponse } from "next/server";
import { denyUnlessAdmin } from "@/lib/auth/admin-route";
import { saveAboutPage } from "@/lib/db/site-content";
import { toErrorResponse } from "@/lib/errors";

/** PATCH /api/admin/site-pages/about  body: { title, subtitle, versionLabel, body } (all strings). */
export async function PATCH(request: NextRequest): Promise<NextResponse> {
  const denied = denyUnlessAdmin(request);
  if (denied) return denied;
  const b = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!b || typeof b.title !== "string" || typeof b.subtitle !== "string" || typeof b.versionLabel !== "string" || typeof b.body !== "string") {
    return NextResponse.json({ error: "BadRequest", message: "Malformed request body" }, { status: 400 });
  }
  try {
    await saveAboutPage({ title: b.title, subtitle: b.subtitle, versionLabel: b.versionLabel, body: b.body });
    return NextResponse.json({ ok: true });
  } catch (error) {
    const { status, body } = toErrorResponse(error);
    return NextResponse.json(body, { status });
  }
}
