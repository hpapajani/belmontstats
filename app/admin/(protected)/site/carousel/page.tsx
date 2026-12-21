import type { Metadata } from "next";
import Link from "next/link";
import { AdminPage } from "@/components/admin/page-template";
import { getSlidesForAdmin, MAX_SLIDES } from "@/lib/db/hero-slides";
import { CarouselManager } from "./carousel-manager";

export const metadata: Metadata = { title: "Homepage carousel · Admin" };
export const dynamic = "force-dynamic";

/** /admin/site/carousel: add, replace, reorder and remove the photos that rotate at the top of the homepage. Reached by the pencil on the homepage. */
export default async function CarouselPage() {
  const slides = await getSlidesForAdmin();
  return (
    <AdminPage title="Homepage carousel">
      <p className="t-label -mt-3 mb-2">
        <Link className="inline-flex min-h-11 items-center text-link hover:underline" href="/">View homepage</Link>
        {" · "}up to {MAX_SLIDES} slides, shown in this order
      </p>
      <CarouselManager slides={slides.map((s) => ({ id: s.id, desktopUrl: s.desktopUrl, altText: s.altText }))} maxSlides={MAX_SLIDES} />
    </AdminPage>
  );
}
