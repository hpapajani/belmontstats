import { boolean, integer, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";

/** Home-page hero slideshow slides, ordered by `position` (admin-managed). */
export const heroSlide = pgTable("hero_slide", {
  id: uuid("id").primaryKey().defaultRandom(),
  desktopUrl: text("desktop_url").notNull(),
  mobileUrl: text("mobile_url").notNull(),
  altText: text("alt_text").notNull().default(""),
  position: integer("position").notNull().default(0),
  active: boolean("active").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});
