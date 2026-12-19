import { NextRequest, NextResponse } from "next/server";
import { denyUnlessAdmin } from "@/lib/auth/admin-route";
import { assertWebp, setAthletePhotos } from "@/lib/db/athlete-admin";
import { getClientIpFromHeaders } from "@/lib/http/client-ip";
import { isUuid } from "@/lib/http/uuid";
import { InvalidImageError, toErrorResponse } from "@/lib/errors";
import { deleteImages, StorageNotConfiguredError, uploadImage } from "@/lib/storage";

type Params = { params: Promise<{ athleteId: string }> };

/** Reads one uploaded file from the form, checks it really is a WebP, returns its bytes. */
async function readWebp(form: FormData, field: string): Promise<Buffer> {
  const file = form.get(field);
  if (!(file instanceof File)) throw new InvalidImageError("Choose a photo first");
  const bytes = new Uint8Array(await file.arrayBuffer());
  assertWebp(bytes);
  return Buffer.from(bytes);
}

/**
 * POST /api/admin/athletes/[athleteId]/photos   (form data)
 *   kind=avatar  + file "avatar"                    -> sets the avatar
 *   kind=banner  + files "desktop" and "mobile"     -> sets BOTH banner crops from one upload session
 * The browser already cropped and converted the images to WebP; the server only checks them and stores them.
 */
export async function POST(request: NextRequest, { params }: Params): Promise<NextResponse> {
  const denied = denyUnlessAdmin(request);
  if (denied) return denied;
  const { athleteId } = await params;
  if (!isUuid(athleteId)) return NextResponse.json({ error: "BadRequest", message: "Bad athlete id" }, { status: 400 });

  const uploaded: string[] = []; // so a half-finished upload can be cleaned up
  try {
    const form = await request.formData();
    const kind = form.get("kind");
    const ip = getClientIpFromHeaders(request.headers);
    if (kind === "avatar") {
      const url = await uploadImage("athlete", `${athleteId}-avatar`, await readWebp(form, "avatar"));
      uploaded.push(url);
      await setAthletePhotos(athleteId, { kind: "avatar", avatarUrl: url }, ip);
      return NextResponse.json({ ok: true, avatarUrl: url });
    }
    if (kind === "banner") {
      const desktop = await readWebp(form, "desktop");
      const mobile = await readWebp(form, "mobile");
      const desktopUrl = await uploadImage("athlete", `${athleteId}-banner-desktop`, desktop);
      uploaded.push(desktopUrl);
      const mobileUrl = await uploadImage("athlete", `${athleteId}-banner-mobile`, mobile);
      uploaded.push(mobileUrl);
      await setAthletePhotos(athleteId, { kind: "banner", bannerDesktopUrl: desktopUrl, bannerMobileUrl: mobileUrl }, ip);
      return NextResponse.json({ ok: true, bannerDesktopUrl: desktopUrl, bannerMobileUrl: mobileUrl });
    }
    throw new InvalidImageError("Unknown photo type");
  } catch (error) {
    await deleteImages(uploaded).catch(() => undefined); // don't leave orphan files behind
    if (error instanceof StorageNotConfiguredError) {
      return NextResponse.json({ error: error.name, message: "Photo storage isn't set up yet (BLOB_READ_WRITE_TOKEN)" }, { status: 503 });
    }
    const { status, body } = toErrorResponse(error);
    return NextResponse.json(body, { status });
  }
}

/** DELETE /api/admin/athletes/[athleteId]/photos?kind=avatar|banner : removes the photo(s). */
export async function DELETE(request: NextRequest, { params }: Params): Promise<NextResponse> {
  const denied = denyUnlessAdmin(request);
  if (denied) return denied;
  const { athleteId } = await params;
  const kind = request.nextUrl.searchParams.get("kind");
  if (!isUuid(athleteId) || (kind !== "avatar" && kind !== "banner")) {
    return NextResponse.json({ error: "BadRequest", message: "Bad request" }, { status: 400 });
  }
  try {
    const ip = getClientIpFromHeaders(request.headers);
    await setAthletePhotos(
      athleteId,
      kind === "avatar" ? { kind: "avatar", avatarUrl: null } : { kind: "banner", bannerDesktopUrl: null, bannerMobileUrl: null },
      ip,
    );
    return NextResponse.json({ ok: true });
  } catch (error) {
    const { status, body } = toErrorResponse(error);
    return NextResponse.json(body, { status });
  }
}
