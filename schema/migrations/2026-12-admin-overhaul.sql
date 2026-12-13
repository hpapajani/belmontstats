-- Admin panel overhaul: two new columns on game and one new table.
-- Additive only (nothing dropped or rewritten) and safe to run twice.
-- Table names are NOT schema-qualified on purpose: the DATABASE_URL's search_path
-- decides whether this lands in `test` (with .env.test) or `public` (with .env).
ALTER TABLE game ADD COLUMN IF NOT EXISTS pin_issued_at timestamptz;
ALTER TABLE game ADD COLUMN IF NOT EXISTS pin_encrypted text;
CREATE TABLE IF NOT EXISTS sync_run (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  source text NOT NULL,
  started_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz,
  status text NOT NULL DEFAULT 'running',
  summary text,
  error text
);
CREATE INDEX IF NOT EXISTS sync_run_source_started_idx ON sync_run (source, started_at DESC);
