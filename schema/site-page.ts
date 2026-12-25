import { pgTable, text, timestamp } from "drizzle-orm/pg-core";

/** Admin-editable Markdown pages (currently just `about`). */
export const sitePage = pgTable("site_page", {
  slug: text("slug").primaryKey(),
  title: text("title").notNull(),
  subtitle: text("subtitle").notNull().default(""),
  versionLabel: text("version_label").notNull().default(""),
  body: text("body").notNull().default(""),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});
