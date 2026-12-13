import { pgEnum, pgTable, text, unique, uuid } from "drizzle-orm/pg-core";
import { season } from "./season";

export const genderEnum = pgEnum("gender", ["boys", "girls"]);

export const team = pgTable(
  "team",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    sport: text("sport").notNull(),
    gender: genderEnum("gender").notNull(),
    seasonId: uuid("season_id")
      .notNull()
      .references(() => season.id),
    /**
     * Admin-uploaded hero background for this season's team (desktop and
     * mobile crops). Null → inherited from the nearest other season
     * (see lib/ui/team-hero.ts).
     */
    heroDesktopUrl: text("hero_desktop_url"),
    heroMobileUrl: text("hero_mobile_url"),
  },
  (table) => [unique().on(table.sport, table.gender, table.seasonId)],
);
