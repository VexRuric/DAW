-- Show Planner (Beta): calendar planning, show icons, planned match counts, repeating series.
--
-- Run in the Supabase SQL editor. Safe to re-run: every step checks first.
-- Nothing is deleted or rewritten; existing shows get empty values for the new columns.
--
-- The planner works without this migration in a basic mode (single shows and repeats, no
-- icon, planned match count or series editing). Running it turns the full planner on.
-- Run this BEFORE you create repeating shows you want to edit as a group later: shows
-- created in basic mode are not linked to a series.

begin;

-- A series groups the shows one repeat rule created, so they can be edited together later.
-- Each show keeps its own name, icon and planned match count; this table is the rule and the link.
create table if not exists public.show_series (
  id               uuid primary key default gen_random_uuid(),
  name             text not null,                      -- the base name, e.g. 'DAW Warehouse LIVE'
  repeat_unit      text not null check (repeat_unit in ('day', 'week', 'month')),
  repeat_every     smallint not null default 1 check (repeat_every between 1 and 52),
  repeat_weekdays  smallint[] not null default '{}',   -- 0 = Sunday .. 6 = Saturday; used when repeat_unit = 'week'
  starts_on        date not null,
  ends_on          date not null check (ends_on >= starts_on),
  created_by       uuid references auth.users(id) on delete set null,
  created_at       timestamptz not null default now()
);

-- New columns on shows. All optional, so every existing row and query keeps working.
alter table public.shows
  add column if not exists icon_url        text,
  add column if not exists planned_matches smallint check (planned_matches is null or planned_matches between 0 and 40),
  add column if not exists series_id       uuid references public.show_series(id) on delete set null;

create index if not exists shows_series_idx on public.shows(series_id) where series_id is not null;

-- Same access as shows: staff only. (The public site reads shows, not series.)
alter table public.show_series enable row level security;

drop policy if exists "staff manage show series" on public.show_series;
create policy "staff manage show series" on public.show_series
  for all using (public.is_staff())
  with check (public.is_staff());

commit;

-- To undo (only if no one has used it yet):
--   alter table public.shows drop column if exists series_id, drop column if exists planned_matches, drop column if exists icon_url;
--   drop table if exists public.show_series;
