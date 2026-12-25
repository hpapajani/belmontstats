-- Site content editors: two new tables (homepage carousel slides, editable About page) plus their starting data.
-- Safe to run more than once ("if not exists" / "where not exists"), and it only ADDS things:
-- no existing table or row is changed. (team.hero_desktop_url / hero_mobile_url already exist in production.)
-- Run it in the Supabase dashboard: SQL Editor -> New query -> paste -> Run.
-- Run it BEFORE deploying the code that uses these tables.

-- Homepage carousel slides, shown in `position` order (schema/hero-slide.ts).
create table if not exists public.hero_slide (
  id uuid primary key default gen_random_uuid(),
  desktop_url text not null,
  mobile_url text not null,
  alt_text text not null default '',
  position integer not null default 0,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Admin-editable markdown pages, currently just the "about" page (schema/site-page.ts).
create table if not exists public.site_page (
  slug text primary key,
  title text not null,
  subtitle text not null default '',
  version_label text not null default '',
  body text not null default '',
  updated_at timestamptz not null default now()
);

-- Start the carousel with today's six photos (these are files inside the website, not uploads),
-- but only when the table is empty, so running this twice never duplicates them.
insert into public.hero_slide (desktop_url, mobile_url, position)
select v.url, v.url, v.pos
from (values
  ('/images/hero/hero-1.webp', 0),
  ('/images/hero/hero-2.webp', 1),
  ('/images/hero/hero-3.webp', 2),
  ('/images/hero/hero-4.webp', 3),
  ('/images/hero/hero-5.webp', 4),
  ('/images/teams/track-boys-header.webp', 5)
) as v(url, pos)
where not exists (select 1 from public.hero_slide);

-- Start the About page with the text that is on the site today, written as markdown
-- (one table row = three cards; the "---" lines are not needed here because there is one panel).
insert into public.site_page (slug, title, subtitle, version_label, body)
values (
  'about',
  'About Belmont Stats',
  'Schedules, box scores, rosters, and career numbers for Belmont High School varsity sports.',
  'Release 1.3 alpha',
$about$| **Student stats crew** Student managers and volunteer crews track game actions from the sideline. For soccer, field hockey, and lacrosse, crews chart goals, assists, shots on target, saves, and disciplinary cards. | **Scraper syncs** Game schedules and final scores sync with public sources, including MaxPreps and Athletic.net, to confirm match slates, meet dates, and dual-meet track outcomes. | **Project history** Belmont Stats started in September 2026 to give Marauder athletes, parents, and alumni a single clean record of varsity athletics across fall, winter, and spring seasons. |
|---|---|---|

## How stat collection works

During home games and selected away contests, student crew members record game actions with paper charts and handheld stat sheets. After the final whistle, designated crew members use game-specific PINs to submit line scores and individual totals into the system.

Each sport family uses an interface tailored to its scoring flow: pitch shot charts for soccer, inning scorecards for baseball and softball, set tallies for volleyball, and match flight results for tennis.

Track and field distance marks and times round to two decimal places to match official league measurements. Dual-meet team scores are recorded to reflect complete win and loss standings.
$about$
)
on conflict (slug) do nothing;
