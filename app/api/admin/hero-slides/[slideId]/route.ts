import { NextRequest, NextResponse } from "next/server";
import { denyUnlessAdmin } from "@/lib/auth/admin-route";
import { moveSlide, purgeSlide, removeSlide, replaceSlideImages, restoreSlide, setSlideAlt } from "@/lib/db/hero-slides";
import { isUuid } from "@/lib/http/uuid";
import { readWebp } from "@/lib/http/webp-upload";
import { toErrorResponse } from "@/lib/errors";
import { deleteImages, StorageNotConfiguredError, uploadImage } from "@/lib/storage";

type Params = { params: Promise<{ slideId: string }> };
const bad = (message = "Malformed request") => NextResponse.json({ error: "BadRequest", message }, { status: 400 });
const fail = (error: unknown) => {
  const { status, body } = toErrorResponse(error);
  return NextResponse.json(body, { status });
};

/** PATCH /api/admin/hero-slides/[slideId]  body: { action: "up" | "down" | "restore" | "alt", alt?: string } */
export async function PATCH(request: NextRequest, { params }: Params): Promise<NextResponse> {
  const denied = denyUnlessAdmin(request);
  if (denied) return denied;
  const { slideId } = await params;
  if (!isUuid(slideId)) return bad("Bad slide id");
  const body = (await request.json().catch(() => null)) as { action?: unknown; alt?: unknown } | null;
  if (!body || typeof body.action !== "string") return bad();
  try {
    if (body.action === "up" || body.action === "down") await moveSlide(slideId, body.action);
    else if (body.action === "restore") await restoreSlide(slideId);
    else if (body.action === "alt" && typeof body.alt === "string") await setSlideAlt(slideId, body.alt);
    else return bad();
    return NextResponse.json({ ok: true });
  } catch (error) {
    return fail(error);
  }
}

/** PUT /api/admin/hero-slides/[slideId]  (form data: "desktop" and "mobile" files): replaces the photos. */
export async function PUT(request: NextRequest, { params }: Params): Promise<NextResponse> {
  const denied = denyUnlessAdmin(request);
  if (denied) return denied;
  const { slideId } = await params;
  if (!isUuid(slideId)) return bad("Bad slide id");
  const uploaded: string[] = [];
  try {
    const form = await request.formData();
    const desktop = await readWebp(form, "desktop");
    const mobile = await readWebp(form, "mobile");
    const desktopUrl = await uploadImage("hero", "slide-desktop", desktop);
    uploaded.push(desktopUrl);
    const mobileUrl = await uploadImage("hero", "slide-mobile", mobile);
    uploaded.push(mobileUrl);
    await replaceSlideImages(slideId, { desktopUrl, mobileUrl });
    return NextResponse.json({ ok: true });
  } catch (error) {
    await deleteImages(uploaded).catch(() => undefined);
    if (error instanceof StorageNotConfiguredError) {
      return NextResponse.json({ error: error.name, message: "Photo storage isn't set up yet (BLOB_READ_WRITE_TOKEN)" }, { status: 503 });
    }
    return fail(error);
  }
}

/** DELETE /api/admin/hero-slides/[slideId] hides the slide (Undo possible). With ?purge=1 it erases a hidden slide for good. */
export async function DELETE(request: NextRequest, { params }: Params): Promise<NextResponse> {
  const denied = denyUnlessAdmin(request);
  if (denied) return denied;
  const { slideId } = await params;
  if (!isUuid(slideId)) return bad("Bad slide id");
  try {
    if (request.nextUrl.searchParams.get("purge") === "1") await purgeSlide(slideId);
    else await removeSlide(slideId);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return fail(error);
  }
}
