import { describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { OTHER_ATHLETE_TABLES, STAT_TABLES } from "@/lib/db/athlete-tables";

/**
 * Guard test: every database table that has an `athlete_id` column must be known to the merge code.
 * If you add a new stat table and forget lib/db/athlete-tables.ts, THIS test fails (not production).
 */
describe("athlete-linked tables", () => {
  it("merge knows every table that has an athlete_id column", async () => {
    const rows = await db.execute<{ table_name: string }>(
      sql`select table_name from information_schema.columns where column_name = 'athlete_id' and table_schema = current_schema()`,
    );
    const inDatabase = [...rows].map((r) => r.table_name).sort();
    const known = [...STAT_TABLES.map((t) => t.sqlName), ...OTHER_ATHLETE_TABLES].sort();
    expect(inDatabase).toEqual(known);
  });
});
