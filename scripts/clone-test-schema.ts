/**
 * One-time (and re-runnable) setup: clones the `public` schema's table
 * structure into a `test` schema on the same database, so `resetDb()` in
 * tests/helpers/db.ts can truncate freely without ever touching real dev
 * data. vitest.config.ts / playwright.config.ts point DATABASE_URL at the
 * `test` schema (via a `search_path` connection option) through .env.test.
 *
 * drizzle-kit push cannot do this — it crashes on introspection against
 * this database (pre-existing environment bug, unrelated). This uses raw
 * SQL instead: `CREATE TABLE ... (LIKE ... INCLUDING ALL)` for columns/
 * defaults/indexes/checks/PKs, then foreign keys separately (LIKE never
 * copies those) via pg_catalog lookups — NOT pg_get_constraintdef string
 * parsing, since that renders schema-unqualified names when the
 * introspecting connection's search_path already matches, which silently
 * produces FKs pointing at the wrong schema.
 *
 * Idempotent: safe to re-run after adding new tables/columns to `public`
 * (existing `test` tables are left alone; only missing ones are created).
 *
 * Run with: node --env-file=.env scripts/clone-test-schema.ts
 */
import postgres from "postgres";

if (!process.env.DATABASE_URL) {
  throw new Error("DATABASE_URL environment variable is required");
}

const sql = postgres(process.env.DATABASE_URL, { max: 1 });

const actionMap: Record<string, string> = {
  a: "NO ACTION",
  r: "RESTRICT",
  c: "CASCADE",
  n: "SET NULL",
  d: "SET DEFAULT",
};

async function main() {
  await sql`CREATE SCHEMA IF NOT EXISTS test`;

  const tables = await sql<{ table_name: string }[]>`
    SELECT table_name FROM information_schema.tables
    WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
    ORDER BY table_name
  `;
  for (const { table_name } of tables) {
    await sql.unsafe(
      `CREATE TABLE IF NOT EXISTS test."${table_name}" (LIKE public."${table_name}" INCLUDING ALL)`,
    );
    console.log(`Table ensured: test.${table_name}`);
  }

  // CREATE TABLE IF NOT EXISTS leaves already-cloned tables untouched, so
  // columns added to `public` later (e.g. athlete.avatar_url) must be synced
  // separately. Additive only: missing columns are added, nothing is dropped.
  const missingColumns = await sql<
    { table_name: string; column_name: string; col_type: string }[]
  >`
    SELECT c.relname AS table_name,
           a.attname AS column_name,
           format_type(a.atttypid, a.atttypmod) AS col_type
    FROM pg_attribute a
    JOIN pg_class c ON c.oid = a.attrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND c.relkind = 'r'
      AND a.attnum > 0 AND NOT a.attisdropped
      AND EXISTS (
        SELECT 1 FROM pg_class tc JOIN pg_namespace tn ON tn.oid = tc.relnamespace
        WHERE tn.nspname = 'test' AND tc.relname = c.relname AND tc.relkind = 'r'
      )
      AND NOT EXISTS (
        SELECT 1 FROM pg_attribute ta
        JOIN pg_class tc ON tc.oid = ta.attrelid
        JOIN pg_namespace tn ON tn.oid = tc.relnamespace
        WHERE tn.nspname = 'test' AND tc.relname = c.relname
          AND ta.attname = a.attname AND ta.attnum > 0 AND NOT ta.attisdropped
      )
  `;
  for (const col of missingColumns) {
    await sql.unsafe(
      `ALTER TABLE test."${col.table_name}" ADD COLUMN "${col.column_name}" ${col.col_type}`,
    );
    console.log(`Column added: test.${col.table_name}.${col.column_name}`);
  }

  const fks = await sql<
    {
      conname: string;
      table_name: string;
      ref_table_name: string;
      cols: string[];
      ref_cols: string[];
      confupdtype: string;
      confdeltype: string;
    }[]
  >`
    SELECT
      con.conname,
      tc.relname AS table_name,
      rc.relname AS ref_table_name,
      array_agg(a.attname ORDER BY k.ord) AS cols,
      array_agg(ra.attname ORDER BY k.ord) AS ref_cols,
      con.confupdtype,
      con.confdeltype
    FROM pg_constraint con
    JOIN pg_class tc ON tc.oid = con.conrelid
    JOIN pg_class rc ON rc.oid = con.confrelid
    JOIN pg_namespace ns ON ns.oid = con.connamespace
    CROSS JOIN LATERAL unnest(con.conkey, con.confkey) WITH ORDINALITY AS k(conkey, confkey, ord)
    JOIN pg_attribute a ON a.attrelid = con.conrelid AND a.attnum = k.conkey
    JOIN pg_attribute ra ON ra.attrelid = con.confrelid AND ra.attnum = k.confkey
    WHERE ns.nspname = 'public' AND con.contype = 'f'
    GROUP BY con.conname, tc.relname, rc.relname, con.confupdtype, con.confdeltype
    ORDER BY con.conname
  `;

  for (const fk of fks) {
    const testConname = `${fk.conname}_test`;
    const exists = await sql<{ n: number }[]>`
      SELECT count(*)::int AS n FROM pg_constraint con
      JOIN pg_namespace ns ON ns.oid = con.connamespace
      WHERE ns.nspname = 'test' AND con.conname = ${testConname}
    `;
    if (exists[0]!.n > 0) {
      continue; // already cloned
    }
    const cols = fk.cols.map((c) => `"${c}"`).join(", ");
    const refCols = fk.ref_cols.map((c) => `"${c}"`).join(", ");
    const onDelete = actionMap[fk.confdeltype];
    const onUpdate = actionMap[fk.confupdtype];
    const stmt = `ALTER TABLE test."${fk.table_name}" ADD CONSTRAINT "${testConname}" FOREIGN KEY (${cols}) REFERENCES test."${fk.ref_table_name}" (${refCols}) ON DELETE ${onDelete} ON UPDATE ${onUpdate}`;
    await sql.unsafe(stmt);
    console.log(`FK added: test.${fk.table_name} -> test.${fk.ref_table_name}`);
  }

  console.log("\nDone.");
  process.exit(0);
}

main().catch((error) => {
  console.error("clone-test-schema failed:", error);
  process.exit(1);
});
