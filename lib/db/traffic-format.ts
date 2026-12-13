// Pure helper (no database), kept apart from traffic.ts so the browser can import it.

/** Plain description of a visited path, for the "Recent visits" list. Pure, so it is unit tested. */
export function describePath(path: string): string {
  if (path === "/" || path === "") return "Home page";
  if (path.startsWith("/box-score/")) return "Box score";
  if (path.startsWith("/team/")) return "Team page";
  if (path.startsWith("/search")) return "Search";
  if (path.startsWith("/athlete/")) return "Athlete page";
  if (path.startsWith("/entry/")) return "Stat entry";
  return path;
}
