-- Athlete edit & merge: two new tables. Safe to run more than once ("if not exists"),
-- and it only ADDS tables: no existing data is touched.
-- Run it in the Supabase dashboard: SQL Editor -> New query -> paste -> Run.
-- Run it BEFORE deploying the code that uses these tables.

-- Nicknames shown on an athlete's profile (defined in schema/athlete-nickname.ts, never created in production).
create table if not exists public.athlete_nickname (
  id uuid primary key default gen_random_uuid(),
  athlete_id uuid not null references public.athlete(id) on delete cascade,
  nickname text not null,
  position integer not null default 0
);

-- One row per merge, with a JSON snapshot so "Undo merge" can restore everything (schema/merge-log.ts).
-- No foreign keys on purpose: the merged-away athlete is deleted.
create table if not exists public.merge_log (
  id uuid primary key default gen_random_uuid(),
  survivor_id uuid not null,
  loser_id uuid not null,
  survivor_name text not null,
  loser_name text not null,
  snapshot jsonb not null,
  ip_address text not null,
  created_at timestamptz not null default now(),
  undone_at timestamptz
);
