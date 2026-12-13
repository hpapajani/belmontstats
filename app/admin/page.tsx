import { redirect } from "next/navigation";

/**
 * `/admin` has no page of its own (decision Q. 6: no separate home). It sends you to Games.
 * Signed out? Games is inside the protected layout, which then sends you on to the login page,
 * so both cases need only this one redirect.
 */
export default function AdminIndexPage() {
  redirect("/admin/games");
}
