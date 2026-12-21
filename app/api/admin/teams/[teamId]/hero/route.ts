import { NextRequest, NextResponse } from "next/server";
import { denyUnlessAdmin } from "@/lib/auth/admin-route";
import { setTeamHero } from "@/lib/db/team-hero";
import { isUuid } from "@/lib/http/uuid";
import { readWebp } from "@/lib/http/webp-upload";
import { toErrorResponse } from "@/lib/errors";
import { deleteImages, StorageNotConfiguredError, uploadImage } from "@/lib/storage";

type Params = { params: Promise<{ teamId: string }> };

const badId = () => NextResponse.json({ error: "BadRequest", message: "Bad team id" }, { status: 400 });

/**
 * POST /api/admin/teams/[teamId]/hero  (form data: files "desktop" and "mobile")
 * The browser already cropped both pictures and converted them to WebP; the server checks and stores them.
 */
export async function POST(request: NextRequest, { params }: Params): Promise<NextResponse> {
  const denied = denyUnlessAdmin(request);
  if (denied) return denied;
  const { teamId } = await params;
  if (!isUuid(teamId)) return badId();

  const uploaded: string[] = []; // so a half-finished upload can be cleaned up
  try {
    const form = await request.formData();
    const desktop = await readWebp(form, "desktop");
    const mobile = await readWebp(form, "mobile");
    const desktopUrl = await uploadImage("team", `${teamId}-hero-desktop`, desktop);
    uploaded.push(desktopUrl);
    const mobileUrl = await uploadImage("team", `${teamId}-hero-mobile`, mobile);
    uploaded.push(mobileUrl);
    await setTeamHero(teamId, { desktopUrl, mobileUrl });
    return NextResponse.json({ ok: true, desktopUrl, mobileUrl });
  } catch (error) {
    await deleteImages(uploaded).catch(() => undefined); // don't leave orphan files behind
    if (error instanceof StorageNotConfiguredError) {
      return NextResponse.json({ error: error.name, message: "Photo storage isn't set up yet (BLOB_READ_WRITE_TOKEN)" }, { status: 503 });
    }
    const { status, body } = toErrorResponse(error);
    return NextResponse.json(body, { status });
  }
}

/** DELETE /api/admin/teams/[teamId]/hero : removes this season's own hero (it then borrows from a nearby season). */
export async function DELETE(request: NextRequest, { params }: Params): Promise<NextResponse> {
  const denied = denyUnlessAdmin(request);
  if (denied) return denied;
  const { teamId } = await params;
  if (!isUuid(teamId)) return badId();
  try {
    await setTeamHero(teamId, null);
    return NextResponse.json({ ok: true });
  } catch (error) {
    const { status, body } = toErrorResponse(error);
    return NextResponse.json(body, { status });
  }
}
