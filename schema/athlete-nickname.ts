import { integer, pgTable, text, uuid } from "drizzle-orm/pg-core";
import { athlete } from "./athlete";

/** Admin-managed nicknames shown in their own section on an athlete's profile. */
export const athleteNickname = pgTable("athlete_nickname", {
  id: uuid("id").primaryKey().defaultRandom(),
  athleteId: uuid("athlete_id")
    .notNull()
    .references(() => athlete.id, { onDelete: "cascade" }),
  nickname: text("nickname").notNull(),
  position: integer("position").notNull().default(0),
});
