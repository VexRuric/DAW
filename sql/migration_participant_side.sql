-- Store which side of a match each participant is on.
--
-- Until now sides were worked out from the order rows came back in, which the
-- database does not guarantee, so tag partners could swap after a re-save.
--
-- Run in the Supabase SQL editor, ideally before the matching code is deployed.
-- Safe to re-run: only rows with no side yet are filled in.

begin;

alter table public.match_participants
  add column if not exists side smallint check (side > 0);

-- Backfill. Only Tag Team and Handicap depend on sides; other match types are
-- left empty. A match is filled only when its sides can be told for certain or
-- from untouched booking order; anything unclear stays empty.
with wrestler_rows as (
  select p.id, p.match_id, p.result, m.match_type,
         row_number() over (partition by p.match_id order by p.ctid) as pos
  from public.match_participants p
  join public.matches m on m.id = p.match_id
  where m.match_type in ('Tag Team', 'Handicap')
    and not m.is_draw
    and p.team_id is null
),
shape as (
  select match_id,
         count(*)                                   as total,
         count(*) filter (where result = 'winner')  as winners,
         count(*) filter (where result = 'loser')   as losers,
         min(pos) filter (where result = 'winner')  as first_winner,
         min(pos) filter (where result = 'loser')   as first_loser
  from wrestler_rows
  group by match_id
),
assigned as (
  select w.id,
    case
      -- Played tag match: each team shares a result
      when w.match_type = 'Tag Team' and s.winners in (2, 3) and s.winners = s.losers and s.total = s.winners + s.losers
        then case when (w.result = 'winner') = (s.first_winner < s.first_loser) then 1 else 2 end
      -- Played handicap: the pair is side 1
      when w.match_type = 'Handicap' and s.total = 3 and s.winners + s.losers = 3 and s.winners in (1, 2)
        then case when (w.result = 'winner') = (s.winners = 2) then 1 else 2 end
      -- Not played yet: rows are still in the order they were booked
      when s.losers = s.total and w.match_type = 'Tag Team' and s.total in (4, 6)
        then case when w.pos <= s.total / 2 then 1 else 2 end
      when s.losers = s.total and w.match_type = 'Handicap' and s.total = 3
        then case when w.pos <= 2 then 1 else 2 end
    end as side
  from wrestler_rows w
  join shape s on s.match_id = w.match_id
)
update public.match_participants p
set side = a.side
from assigned a
where a.id = p.id and p.side is null and a.side is not null;

commit;

-- Tell the API about the new column straight away
notify pgrst, 'reload schema';
