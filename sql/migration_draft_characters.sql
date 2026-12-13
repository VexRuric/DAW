-- =====================================================================
-- Saved characters and factions that have not applied to DAW yet.
--
-- Adds the status 'draft'. A draft belongs to its creator, who can edit
-- it freely and later "Apply for DAW" (draft -> pending).
--
-- Run in the Supabase SQL editor BEFORE deploying the matching code.
-- Safe to re-run; works with the currently deployed code too.
-- =====================================================================
begin;

alter table wrestlers drop constraint if exists wrestlers_status_check;
alter table wrestlers add constraint wrestlers_status_check
  check (status in ('draft', 'pending', 'hired', 'retired', 'released', 'rejected', 'disbanded'));

alter table teams drop constraint if exists teams_status_check;
alter table teams add constraint teams_status_check
  check (status in ('draft', 'pending', 'hired', 'retired', 'released', 'rejected', 'disbanded'));

-- A draft must stay off the roster: inactive and without a brand.
drop policy if exists "fans submit wrestlers" on wrestlers;
create policy "fans submit wrestlers" on wrestlers
  for insert with check (
    submitted_by = auth.uid()
    and (status = 'pending' or (status = 'draft' and active = false and brand is null))
  );

drop policy if exists "fans edit own drafts" on wrestlers;
create policy "fans edit own drafts" on wrestlers
  for update using (submitted_by = auth.uid() and status = 'draft')
  with check (submitted_by = auth.uid() and status in ('draft', 'pending') and active = false and brand is null);

drop policy if exists "fans submit teams" on teams;
create policy "fans submit teams" on teams
  for insert with check (
    submitted_by = auth.uid()
    and (status = 'pending' or (status = 'draft' and active = false and brand is null))
  );

drop policy if exists "fans edit own drafts" on teams;
create policy "fans edit own drafts" on teams
  for update using (submitted_by = auth.uid() and status = 'draft')
  with check (submitted_by = auth.uid() and status in ('draft', 'pending') and active = false and brand is null);

commit;
