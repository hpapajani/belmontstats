import type { Metadata } from "next";
import Link from "next/link";
import { AdminPage } from "@/components/admin/page-template";
import { getAboutPage } from "@/lib/db/site-content";
import { AboutEditor } from "./about-editor";

export const metadata: Metadata = { title: "About page · Admin" };
export const dynamic = "force-dynamic";

/**
 * /admin/site/about: edit the About page as markdown. DESKTOP ONLY (design review Q. 13): the two-pane editor
 * does not fit a phone, so under 768px wide this page shows a short note instead. Reached by the pencil on /about.
 */
export default async function AboutAdminPage() {
  const about = await getAboutPage();
  return (
    <AdminPage title="About page">
      {/* Phones: just a note and a way back. */}
      <div className="space-y-3 md:hidden">
        <p className="t-body">Open this page on a laptop to edit About.</p>
        <Link className="inline-flex min-h-11 items-center text-link hover:underline" href="/admin">Back to admin home</Link>
      </div>
      <div className="hidden md:block">
        <p className="t-label -mt-3 mb-4">
          <Link className="inline-flex min-h-11 items-center text-link hover:underline" href="/about">View About page</Link>
        </p>
        <AboutEditor initial={about} />
      </div>
    </AdminPage>
  );
}
