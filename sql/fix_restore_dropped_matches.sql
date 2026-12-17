-- Restore 8 matches the one-time xlsx import dropped.
--
-- WHY: on 8 show dates the xlsx has two rows sharing one match number, and the import kept
-- only one. This adds back the dropped row of each pair (9 minus the "Vacant" belt-drop row
-- on 2022-12-02, which is intentionally not a match).
--
-- REVIEW BEFORE RUNNING in the Supabase SQL editor of the DAW project. Not applied by Claude.
-- Safe to re-run: each restored match is tagged in matches.notes and skipped if already there.
-- Nothing existing is edited or deleted.
--
-- Things to check:
--  1. Match number: each restored match takes the next free number on its show (it lands at
--     the end of the card). The xlsx number was already in use, so the original slot can't be kept.
--  2. Titles: the xlsx says "Womens Champion" and "Mens Chat Champion", which are not rows in
--     `titles` any more. They are mapped to "Women's WORLD Championship" and "Twitch Chat
--     Championship" (the names other matches on those dates already use). Fix the two
--     title names in the list below if that's wrong. The script stops if a title isn't found.
--  3. Write-ins: Sensational Sherri, Paul Bearer and CM Punk are not in `wrestlers`, so they
--     are stored as write-in names.
--  4. Ratings are the xlsx 1-10 value halved (the site stores 0.5-5.0).
--  5. Kate vs ChelBeCool (2025-01-31) is a title match. If title history is worked out from
--     matches, it will now count ChelBeCool as the winner that night.
--
-- Undo: delete from matches where notes like 'xlsx restore:%';  (participants go with it
-- only if match_participants.match_id is ON DELETE CASCADE; otherwise delete those first.)

begin;

do $$
declare
  r        record;
  p        jsonb;
  v_show   uuid;
  v_match  uuid;
  v_title  uuid;
  v_wr     uuid;
  v_no     int;
  v_n      int;
begin
  for r in
    select * from (values
      -- show_date, match_type, stipulation, title, rating, note, participants
      -- participants: n = name, r = result, s = side, w = true when stored as a write-in
      ('2024-10-04', 'Single',   null,                   null,                         4.0, 'JAGJason vs Butteredham',
        '[{"n":"JAGJason","r":"winner","s":1},{"n":"Butteredham","r":"loser","s":2}]'),
      ('2025-01-31', 'Single',   'Falls Count Anywhere', 'Women''s WORLD Championship', 3.5, 'Kate vs ChelBeCool',
        '[{"n":"Kate","r":"loser","s":1},{"n":"ChelBeCool","r":"winner","s":2}]'),
      ('2025-02-21', 'Tag Team', null,                   null,                         3.5, 'Bonesy and Sensational Sherri vs Izzy and Paul Bearer',
        '[{"n":"Bonesy","r":"loser","s":1},{"n":"Sensational Sherri","r":"loser","s":1,"w":true},{"n":"Izzy","r":"winner","s":2},{"n":"Paul Bearer","r":"winner","s":2,"w":true}]'),
      ('2025-02-21', 'Single',   null,                   null,                         3.5, 'Coolbro vs Ruric',
        '[{"n":"Coolbro","r":"loser","s":1},{"n":"Ruric","r":"winner","s":2}]'),
      ('2025-02-28', 'Single',   'Steel Cage',           null,                         0.5, 'Daware vs CM Punk',
        '[{"n":"Daware","r":"winner","s":1},{"n":"CM Punk","r":"loser","s":2,"w":true}]'),
      ('2025-07-25', 'Single',   null,                   'Twitch Chat Championship',   3.0, 'Potassium vs BuddyHolland',
        '[{"n":"Potassium","r":"winner","s":1},{"n":"BuddyHolland","r":"loser","s":2}]'),
      ('2025-08-22', 'Single',   null,                   null,                         5.0, 'Speczii vs Terran',
        '[{"n":"Speczii","r":"loser","s":1},{"n":"Terran","r":"winner","s":2}]'),
      ('2026-03-06', 'Single',   null,                   null,                         4.0, 'Clorox vs Ando',
        '[{"n":"Clorox","r":"loser","s":1},{"n":"Ando","r":"winner","s":2}]')
    ) as t(show_date, mtype, stip, title_name, rating, note, parts)
  loop
    select count(*) into v_n from public.shows where show_date = r.show_date::date;
    if v_n <> 1 then
      raise exception 'Expected exactly one show on %, found %', r.show_date, v_n;
    end if;
    select id into v_show from public.shows where show_date = r.show_date::date;

    -- already restored on an earlier run
    continue when exists (
      select 1 from public.matches where show_id = v_show and notes = 'xlsx restore: ' || r.note);

    v_title := null;
    if r.title_name is not null then
      select id into v_title from public.titles where name = r.title_name;
      if v_title is null then raise exception 'Title not found: %', r.title_name; end if;
    end if;

    select coalesce(max(match_number), 0) + 1 into v_no from public.matches where show_id = v_show;

    insert into public.matches
      (show_id, match_number, match_type, stipulation, is_title_match, title_id,
       is_mitb, mitb_cashin, defeat_type, rating, is_draw, notes)
    values
      (v_show, v_no, r.mtype, r.stip, v_title is not null, v_title,
       false, false, 'Pin', r.rating, false, 'xlsx restore: ' || r.note)
    returning id into v_match;

    for p in select * from jsonb_array_elements(r.parts::jsonb) loop
      if coalesce((p->>'w')::boolean, false) then
        insert into public.match_participants (match_id, write_in_name, result, side)
        values (v_match, p->>'n', p->>'r', (p->>'s')::smallint);
      else
        select count(*) into v_n from public.wrestlers where lower(name) = lower(p->>'n');
        if v_n <> 1 then raise exception 'Wrestler "%" matched % rows', p->>'n', v_n; end if;
        select id into v_wr from public.wrestlers where lower(name) = lower(p->>'n');
        insert into public.match_participants (match_id, wrestler_id, result, side)
        values (v_match, v_wr, p->>'r', (p->>'s')::smallint);
      end if;
    end loop;
  end loop;
end $$;

-- Check: should list 8 rows after a first run
select s.show_date, m.match_number, m.match_type, m.is_title_match, m.rating, m.notes
from public.matches m join public.shows s on s.id = m.show_id
where m.notes like 'xlsx restore:%'
order by s.show_date, m.match_number;

commit;
