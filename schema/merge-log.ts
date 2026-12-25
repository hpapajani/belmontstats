import { jsonb, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";

/**
 * One row per athlete merge (see lib/db/athlete-merge.ts).
 *
 * `snapshot` is a JSON copy of everything the merge changed or deleted, so the
 * "Undo merge" button can put it all back. Think of it like a Python dict saved
 * to disk before you overwrite things. It holds the removed athlete's profile,
 * their original stat rows, roster entries, nicknames and game-event ids.
 *
 * `survivorId` / `loserId` are plain uuids with NO foreign key on purpose:
 * the loser's athlete row is deleted by the merge, and a foreign key would
 * refuse that. `undoneAt` is set when the merge has been undone.
 */
export const mergeLog = pgTable("merge_log", {
  id: uuid("id").primaryKey().defaultRandom(),
  survivorId: uuid("survivor_id").notNull(),
  loserId: uuid("loser_id").notNull(),
  /** Names at merge time, so the history line can still read "Merged Maya Chenn into Maya Chen". */
  survivorName: text("survivor_name").notNull(),
  loserName: text("loser_name").notNull(),
  snapshot: jsonb("snapshot").notNull(),
  ipAddress: text("ip_address").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  undoneAt: timestamp("undone_at", { withTimezone: true }),
});
