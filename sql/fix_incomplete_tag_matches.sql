-- Complete two tag matches that kept only the losing team.
--
-- WHY: in the xlsx these matches had a winning pair with no team name, and the one-time import
-- dropped any name it couldn't resolve, so only the losing team was stored:
--   2024-10-04, match 1: lolJakes and Christian def. Power Rangers (Pin)
--   2026-03-06, match 1: BuddyHolland and Uncle Vac def. Capn and the Willie (Pin)
--
-- REVIEW BEFORE RUNNING in the Supabase SQL editor of the DAW project. Not applied by Claude.
-- Independent of fix_restore_dropped_matches.sql (either order works).
-- Safe to re-run: a match that already has wrestler rows is skipped.
-- It adds the winners as individual wrestler rows (side 1) and sets the existing losing team
-- row to side 2. Nothing is deleted and no existing result is changed.
--
-- Undo: delete the added rows (wrestler rows on these two matches) and set side back to null.

begin;

do $$
declare
  r       record;
  v_match uuid;
  v_n     int;
  w       text;
  v_wr    uuid;
begin
  for r in
    select * from (values
      ('2024-10-04', 'Power Rangers',       array['LolJakes', 'Christian']),
      ('2026-03-06', 'Capn and the Willie', array['BuddyHolland', 'Uncle Vac'])
    ) as t(show_date, loser_team, winners)
  loop
    select count(*) into v_n
    from public.matches m
    join public.shows s on s.id = m.show_id
    join public.match_participants p on p.match_id = m.id
    join public.teams t on t.id = p.team_id
    where s.show_date = r.show_date::date and m.match_number = 1
      and m.match_type = 'Tag Team' and t.name = r.loser_team;
    if v_n <> 1 then
      raise exception 'Expected one tag match 1 with % on %, found %', r.loser_team, r.show_date, v_n;
    end if;

    select m.id into v_match
    from public.matches m
    join public.shows s on s.id = m.show_id
    join public.match_participants p on p.match_id = m.id
    join public.teams t on t.id = p.team_id
    where s.show_date = r.show_date::date and m.match_number = 1
      and m.match_type = 'Tag Team' and t.name = r.loser_team;

    -- already completed on an earlier run
    continue when exists (
      select 1 from public.match_participants where match_id = v_match and wrestler_id is not null);

    foreach w in array r.winners loop
      select count(*) into v_n from public.wrestlers where lower(name) = lower(w);
      if v_n <> 1 then raise exception 'Wrestler "%" matched % rows', w, v_n; end if;
      select id into v_wr from public.wrestlers where lower(name) = lower(w);
      insert into public.match_participants (match_id, wrestler_id, result, side)
      values (v_match, v_wr, 'winner', 1);
    end loop;

    update public.match_participants set side = 2
    where match_id = v_match and team_id is not null and side is null;
  end loop;
end $$;

-- Check: each match should now show 2 winners (side 1) and the losing team (side 2)
select s.show_date, m.match_number, p.result, p.side, coalesce(w.name, t.name) as who
from public.matches m
join public.shows s on s.id = m.show_id
join public.match_participants p on p.match_id = m.id
left join public.wrestlers w on w.id = p.wrestler_id
left join public.teams t on t.id = p.team_id
where s.show_date in ('2024-10-04', '2026-03-06') and m.match_number = 1 and m.match_type = 'Tag Team'
order by s.show_date, p.side;

commit;
