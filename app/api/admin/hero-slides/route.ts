import { NextRequest, NextResponse } from "next/server";
import { denyUnlessAdmin } from "@/lib/auth/admin-route";
import { addSlide } from "@/lib/db/hero-slides";
import { readWebp } from "@/lib/http/webp-upload";
import { toErrorResponse } from "@/lib/errors";
import { deleteImages, StorageNotConfiguredError, uploadImage } from "@/lib/storage";

/** POST /api/admin/hero-slides  (form data: files "desktop" and "mobile", text "alt"): adds a slide at the end. */
export async function POST(request: NextRequest): Promise<NextResponse> {
  const denied = denyUnlessAdmin(request);
  if (denied) return denied;
  const uploaded: string[] = [];
  try {
    const form = await request.formData();
    const desktop = await readWebp(form, "desktop");
    const mobile = await readWebp(form, "mobile");
    const alt = form.get("alt");
    const desktopUrl = await uploadImage("hero", "slide-desktop", desktop);
    uploaded.push(desktopUrl);
    const mobileUrl = await uploadImage("hero", "slide-mobile", mobile);
    uploaded.push(mobileUrl);
    const slide = await addSlide({ desktopUrl, mobileUrl, altText: typeof alt === "string" ? alt : "" });
    return NextResponse.json({ ok: true, slide });
  } catch (error) {
    await deleteImages(uploaded).catch(() => undefined);
    if (error instanceof StorageNotConfiguredError) {
      return NextResponse.json({ error: error.name, message: "Photo storage isn't set up yet (BLOB_READ_WRITE_TOKEN)" }, { status: 503 });
    }
    const { status, body } = toErrorResponse(error);
    return NextResponse.json(body, { status });
  }
}
