import { boolean, integer, pgTable, text, uuid } from "drizzle-orm/pg-core";

export const athlete = pgTable("athlete", {
  id: uuid("id").primaryKey().defaultRandom(),
  firstName: text("first_name").notNull(),
  lastName: text("last_name").notNull(),
  grade: integer("grade"),
  /**
   * NEW (003-v3-roadmap/class-year-alumni-model): graduation year. Once
   * set, this is the single source of truth for grade/alumni status
   * (computed via lib/athlete/grade.ts's computeGrade()) — `grade` above
   * is only read as a fallback for athletes not yet migrated.
   */
  classYear: integer("class_year"),
  /** Admin-uploaded square avatar (WebP URL in Vercel Blob). Null → silhouette. */
  avatarUrl: text("avatar_url"),
  /** Admin-uploaded profile banner, separate crops for desktop and mobile. */
  bannerDesktopUrl: text("banner_desktop_url"),
  bannerMobileUrl: text("banner_mobile_url"),
  /**
   * NEW (legal audit T1.4, finding F3): "hide from public site" switch. When
   * true, the athlete's name never appears on any public page, search result
   * or AI answer (box scores show "Athlete 1" instead). Their stats stay in
   * the database so team totals still add up. Used for directory-information
   * opt-outs and removal requests. Toggled from the admin roster screen.
   */
  isHidden: boolean("is_hidden").notNull().default(false),
});
