/**
 * Live tracking: ADDITIVE database changes. Nothing is dropped, renamed or rewritten.
 *
 *   - new table  game_event            (one row per tap the stats crew makes)
 *   - new table  game_stat_basketball  (basketball's own box score table)
 *   - new column game.finished_at      (when the crew last pressed Finish)
 *   - new column roster_entry.is_goalie (so the live screen can show the GK badge)
 *
 * Every statement uses IF NOT EXISTS, so it is safe to run twice.
 * Old code keeps working after this runs: it simply does not know about the new
 * tables and columns. (The new code needs them, so run this BEFORE deploying.)
 *
 * Why not `drizzle-kit push`? scripts/clone-test-schema.ts documents that push
 * crashes while reading this database (an existing environment problem), so the
 * same approach is used here: plain SQL.
 *
 * Run with:   node --env-file=.env scripts/migrate-live-tracking.ts
 * Then run:   node --env-file=.env scripts/clone-test-schema.ts   (copies the new tables into the `test` schema)
 */
import postgres from "postgres";

if (!process.env.DATABASE_URL) {
  throw new Error("DATABASE_URL environment variable is required");
}

const sql = postgres(process.env.DATABASE_URL, { max: 1 });

async function main() {
  // Safety check first (read only): did any basketball game already get stats saved in the
  // soccer table? Basketball is moving to its own table, so such rows would stop showing.
  const rows = await sql<{ count: string }[]>`
    SELECT count(*)::text AS count
    FROM public.game_stat_invasion s
    JOIN public.game g ON g.id = s.game_id
    JOIN public.team t ON t.id = g.team_id
    WHERE t.sport = 'basketball'
  `;
  const count = rows[0]?.count ?? "0";
  console.log(`Existing basketball rows in game_stat_invasion: ${count}`);
  if (count !== "0") {
    console.log("STOP: basketball stats already exist in the soccer table. Migrate them before switching. Nothing was changed.");
    await sql.end();
    process.exit(1);
  }

  await sql.begin(async (tx) => {
    await tx.unsafe(`
      CREATE TABLE IF NOT EXISTS public.game_event (
        id uuid PRIMARY KEY,
        game_id uuid NOT NULL REFERENCES public.game(id),
        athlete_id uuid REFERENCES public.athlete(id),
        type text NOT NULL,
        x real,
        y real,
        contributor_name text NOT NULL,
        occurred_at timestamptz NOT NULL,
        received_at timestamptz NOT NULL DEFAULT now(),
        deleted_at timestamptz
      )`);
    await tx.unsafe(`CREATE INDEX IF NOT EXISTS game_event_game_id_idx ON public.game_event (game_id)`);
    await tx.unsafe(`
      CREATE TABLE IF NOT EXISTS public.game_stat_basketball (
        game_id uuid NOT NULL REFERENCES public.game(id),
        athlete_id uuid NOT NULL REFERENCES public.athlete(id),
        points integer NOT NULL DEFAULT 0,
        rebounds integer NOT NULL DEFAULT 0,
        assists integer NOT NULL DEFAULT 0,
        steals integer NOT NULL DEFAULT 0,
        blocks integer NOT NULL DEFAULT 0,
        turnovers integer NOT NULL DEFAULT 0,
        fouls integer NOT NULL DEFAULT 0,
        PRIMARY KEY (game_id, athlete_id)
      )`);
    await tx.unsafe(`ALTER TABLE public.game ADD COLUMN IF NOT EXISTS finished_at timestamptz`);
    await tx.unsafe(`ALTER TABLE public.roster_entry ADD COLUMN IF NOT EXISTS is_goalie boolean NOT NULL DEFAULT false`);
  });

  console.log("Done: game_event, game_stat_basketball, game.finished_at, roster_entry.is_goalie are in place.");
  await sql.end();
}

main().catch(async (error) => {
  console.error(error);
  await sql.end();
  process.exit(1);
});
