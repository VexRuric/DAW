-- Fill the matches whose participants the one-time xlsx import dropped.
--
-- WHY: 81 matches exist in the database with nobody booked in them. The import skipped
-- every participant it could not match to a wrestler or team (guest stars, unnamed pairs, teams
-- written in brackets, typos). This adds the people back from the xlsx (347 participant rows).
--
-- REVIEW BEFORE RUNNING in the Supabase SQL editor of the DAW project. Not applied by Claude.
-- Only matches that currently have NO participants are touched; nothing existing is edited or
-- deleted. Safe to re-run: a match that already has participants is skipped.
--
-- How names are stored:
--   t = a team in `teams`      w = a wrestler in `wrestlers`      x = a write-in name (not in the roster)
--   Guest stars (Triple H, CM Punk, ...) and teams that are not in `teams` are write-ins.
--   Results: winners come from the xlsx winner column, everyone else 'loser' ('draw' if the xlsx marks a draw).
--   Sides: one number per side of a "vs"; Royal Rumbles and other fields have no side.
--
-- Review these (the xlsx text was ambiguous), also listed in empty_matches_report.txt:
--   2022-06-01 #3   "Sweets and Pasta and The Swamp Sisters (Izzy and Kate)": read as Sweets+Pasta vs the Swamp Sisters
--   2022-09-02 #8   "Meeks Open Challenge": one write-in, no opponent in the xlsx
--   2024-12-13 #6   "Izzy Buddyholland": one write-in, probably two people
--   2026-11-06 #1, #2 and 2026-11-13 #1 are future 'Singles' placeholders with no xlsx row: left empty on purpose.
--
-- Undo: delete the participants of the matches listed in the check query at the end.

begin;

do $$
declare
  r        record;
  p        jsonb;
  v_n      int;
  v_match  uuid;
  v_id     uuid;
  v_done   int := 0;
  v_skip   int := 0;
begin
  for r in
    select * from (values
      ('2022-05-27', 6, '[{"n":"Ando","k":"w","r":"winner","s":1},{"n":"Potassium","k":"w","r":"loser","s":2}]'),
      ('2022-05-27', 7, '[{"n":"Daware","k":"w","r":"loser","s":1},{"n":"Squirrelpool","k":"w","r":"winner","s":2}]'),
      ('2022-05-27', 8, '[{"n":"Skribblez","k":"w","r":"loser","s":1},{"n":"Meeks","k":"w","r":"winner","s":2}]'),
      ('2022-05-27', 9, '[{"n":"Speczii","k":"w","r":"loser","s":1},{"n":"Sweets","k":"w","r":"winner","s":2}]'),
      ('2022-06-01', 3, '[{"n":"Sweets","k":"w","r":"winner","s":1},{"n":"Pasta","k":"w","r":"winner","s":1},{"n":"The Swamp Sisters","k":"t","r":"loser","s":2}]'),
      ('2022-06-17', 7, '[{"n":"Daware","k":"w","r":"loser","s":1},{"n":"HarrisonClyde","k":"w","r":"loser","s":1},{"n":"Butteredham","k":"w","r":"winner","s":2},{"n":"Squirrelpool","k":"w","r":"winner","s":2}]'),
      ('2022-07-08', 2, '[{"n":"Celduiin","k":"w","r":"winner","s":1},{"n":"Pyropixie","k":"w","r":"winner","s":1},{"n":"Speczii","k":"w","r":"loser","s":2},{"n":"Pixieixie","k":"w","r":"loser","s":2}]'),
      ('2022-07-15', 8, '[{"n":"Sweets","k":"w","r":"winner","s":1},{"n":"Pyropixie","k":"w","r":"winner","s":1},{"n":"Speczii","k":"w","r":"loser","s":2},{"n":"Izzy","k":"w","r":"loser","s":2}]'),
      ('2022-08-05', 4, '[{"n":"Potassium","k":"w","r":"loser","s":1},{"n":"Kate","k":"w","r":"loser","s":1},{"n":"Bonesy","k":"w","r":"winner","s":2},{"n":"Izzy","k":"w","r":"winner","s":2}]'),
      ('2022-09-02', 8, '[{"n":"Meeks Open Challenge","k":"x","r":"loser","s":1}]'),
      ('2022-11-04', 6, '[{"n":"Izzy","k":"w","r":"loser","s":1},{"n":"Pyropixie","k":"w","r":"loser","s":1},{"n":"Speczii","k":"w","r":"winner","s":2},{"n":"Celduiin","k":"w","r":"winner","s":2}]'),
      ('2022-11-11', 8, '[{"n":"Sweets","k":"w","r":"winner","s":1},{"n":"Liv Morgan","k":"w","r":"winner","s":1},{"n":"MamaSquirrel","k":"w","r":"loser","s":2},{"n":"Pyropixie","k":"w","r":"loser","s":2}]'),
      ('2022-11-18', 8, '[{"n":"Sweets","k":"w","r":"winner","s":1},{"n":"Liv Morgan","k":"w","r":"winner","s":1},{"n":"Pixieixie","k":"w","r":"loser","s":2},{"n":"Kate","k":"w","r":"loser","s":2}]'),
      ('2022-12-23', 2, '[{"n":"Pasta","k":"w","r":"loser","s":1},{"n":"Terran","k":"w","r":"loser","s":1},{"n":"Sweets","k":"w","r":"winner","s":2},{"n":"Aendi","k":"w","r":"winner","s":2}]'),
      ('2022-12-30', 7, '[{"n":"Capn and the Willie","k":"t","r":"winner","s":1},{"n":"Cimmerian Shade","k":"t","r":"loser","s":2}]'),
      ('2022-12-30', 12, '[{"n":"CapnMattchew","k":"w","r":"winner"},{"n":"Squirrelpool","k":"w","r":"loser"},{"n":"Dorito","k":"w","r":"loser"},{"n":"Skribblez","k":"w","r":"loser"},{"n":"Revolver","k":"w","r":"loser"},{"n":"Tombwolf","k":"w","r":"loser"},{"n":"Delzak","k":"w","r":"loser"},{"n":"Daware","k":"w","r":"loser"},{"n":"Meeks","k":"w","r":"loser"},{"n":"Bonesy","k":"w","r":"loser"},{"n":"PigPoacher","k":"w","r":"loser"},{"n":"Bearclaw","k":"w","r":"loser"},{"n":"Gingerlord","k":"w","r":"loser"},{"n":"Clorox","k":"w","r":"loser"},{"n":"Batman","k":"w","r":"loser"},{"n":"Coolbro","k":"w","r":"loser"},{"n":"Nikeeshoe","k":"w","r":"loser"},{"n":"Druncle","k":"w","r":"loser"},{"n":"LolJakes","k":"w","r":"loser"},{"n":"Jarrod","k":"w","r":"loser"},{"n":"Seirion","k":"w","r":"loser"},{"n":"JarOfEyes","k":"w","r":"loser"},{"n":"Charlie","k":"w","r":"loser"},{"n":"BrokenP1ank","k":"w","r":"loser"},{"n":"Menitcide","k":"x","r":"loser"},{"n":"Remi","k":"w","r":"loser"},{"n":"HarrisonClyde","k":"w","r":"loser"},{"n":"Ando","k":"w","r":"loser"},{"n":"Butteredham","k":"w","r":"loser"},{"n":"Potassium","k":"w","r":"loser"}]'),
      ('2023-01-06', 6, '[{"n":"Pyropixie","k":"w","r":"winner","s":1},{"n":"Aendi","k":"w","r":"winner","s":1},{"n":"Terran","k":"w","r":"loser","s":2},{"n":"Pasta","k":"w","r":"loser","s":2}]'),
      ('2023-01-13', 9, '[{"n":"Squirrelpool","k":"w","r":"winner","s":1},{"n":"Meeks","k":"w","r":"winner","s":1},{"n":"HarrisonClyde","k":"w","r":"loser","s":2},{"n":"CapnMattchew","k":"w","r":"loser","s":2}]'),
      ('2023-01-20', 4, '[{"n":"Speczii","k":"w","r":"loser","s":1},{"n":"Kate","k":"w","r":"loser","s":1},{"n":"Pyropixie","k":"w","r":"winner","s":2},{"n":"Pasta","k":"w","r":"winner","s":2}]'),
      ('2023-02-03', 8, '[{"n":"Squirrelpool","k":"w","r":"winner","s":1},{"n":"CapnMattchew","k":"w","r":"winner","s":1},{"n":"Machine Gun Kelly","k":"x","r":"loser","s":2},{"n":"Logan Paul","k":"w","r":"loser","s":2}]'),
      ('2023-02-03', 12, '[{"n":"Jarrod","k":"w","r":"winner","s":1},{"n":"Batman","k":"w","r":"winner","s":1},{"n":"Gingerlord","k":"w","r":"winner","s":1},{"n":"Triple H","k":"x","r":"loser","s":2},{"n":"Randy Orton","k":"w","r":"loser","s":2},{"n":"Batista","k":"x","r":"loser","s":2}]'),
      ('2023-02-03', 14, '[{"n":"Doudrop","k":"w","r":"winner"},{"n":"Dakota Kai","k":"w","r":"loser"},{"n":"Asuka","k":"w","r":"loser"},{"n":"Celduiin","k":"w","r":"loser"},{"n":"Kate","k":"w","r":"loser"},{"n":"Stacy Keibler","k":"w","r":"loser"},{"n":"Shotzi","k":"w","r":"loser"},{"n":"Bianca Belair","k":"w","r":"loser"},{"n":"Charolette Flair","k":"x","r":"loser"},{"n":"Ronda Rousey","k":"x","r":"loser"},{"n":"Nikki Cross","k":"x","r":"loser"},{"n":"Shayna Baszler","k":"w","r":"loser"},{"n":"MrsSquirrel","k":"w","r":"loser"},{"n":"Candice LeRae","k":"w","r":"loser"},{"n":"Rhea Ripley","k":"w","r":"loser"},{"n":"Becky Lynch","k":"w","r":"loser"},{"n":"Pyropixie","k":"w","r":"loser"},{"n":"Speczii","k":"w","r":"loser"},{"n":"Terran","k":"w","r":"loser"},{"n":"MamaSquirrel","k":"w","r":"loser"},{"n":"Liv Morgan","k":"w","r":"loser"},{"n":"Bailey","k":"x","r":"loser"},{"n":"Natalya","k":"w","r":"loser"},{"n":"Sweets","k":"w","r":"loser"},{"n":"Izzy","k":"w","r":"loser"},{"n":"Io Shirai","k":"w","r":"loser"},{"n":"Aendi","k":"w","r":"loser"},{"n":"Pixieixie","k":"w","r":"loser"},{"n":"Pasta","k":"w","r":"loser"},{"n":"Alexa Bless","k":"x","r":"loser"}]'),
      ('2023-02-10', 1, '[{"n":"Reach for the Ropes","k":"t","r":"loser","s":1},{"n":"Brick Shit House","k":"t","r":"loser","s":2},{"n":"Reckless Rebels","k":"t","r":"loser","s":3},{"n":"Goon Squad","k":"t","r":"winner","s":4}]'),
      ('2023-02-17', 6, '[{"n":"Pyropixie","k":"w","r":"winner","s":1},{"n":"Terran","k":"w","r":"winner","s":1},{"n":"Sweets","k":"w","r":"loser","s":2},{"n":"Celduiin","k":"w","r":"loser","s":2}]'),
      ('2023-02-24', 5, '[{"n":"LolJakes","k":"w","r":"winner","s":1},{"n":"Potassium","k":"w","r":"winner","s":1},{"n":"MisterBonesy","k":"x","r":"loser","s":2},{"n":"Gingerlord","k":"w","r":"loser","s":2}]'),
      ('2023-03-17', 5, '[{"n":"Aendi","k":"w","r":"loser","s":1},{"n":"Pyropixie","k":"w","r":"loser","s":1},{"n":"Speczii","k":"w","r":"winner","s":2},{"n":"Celduiin","k":"w","r":"winner","s":2}]'),
      ('2023-03-24', 4, '[{"n":"Charlie","k":"w","r":"loser","s":1},{"n":"Clorox","k":"w","r":"loser","s":1},{"n":"LolJakes","k":"w","r":"winner","s":2},{"n":"Potassium","k":"w","r":"winner","s":2}]'),
      ('2023-03-31', 8, '[{"n":"CapnMattchew","k":"w","r":"winner","s":1},{"n":"Daware","k":"w","r":"winner","s":1},{"n":"Squirrelpool","k":"w","r":"loser","s":2},{"n":"Bonesy","k":"w","r":"loser","s":2}]'),
      ('2023-04-07', 9, '[{"n":"Sweets","k":"w","r":"winner","s":1},{"n":"Speczii","k":"w","r":"winner","s":1},{"n":"Pyropixie","k":"w","r":"loser","s":2},{"n":"Terran","k":"w","r":"loser","s":2}]'),
      ('2023-05-05', 1, '[{"n":"Slapjax","k":"w","r":"draw","s":1},{"n":"Slaghammers","k":"w","r":"draw","s":1},{"n":"Novert","k":"w","r":"draw","s":2},{"n":"Charlie","k":"w","r":"draw","s":2}]'),
      ('2023-05-19', 11, '[{"n":"Ruric","k":"w","r":"winner","s":1},{"n":"Quixpop","k":"w","r":"winner","s":1},{"n":"Meeks","k":"w","r":"loser","s":2},{"n":"PigPoacher","k":"w","r":"loser","s":2}]'),
      ('2023-05-26', 5, '[{"n":"Daware","k":"w","r":"winner","s":1},{"n":"Clorox","k":"w","r":"winner","s":1},{"n":"Coolbro","k":"w","r":"loser","s":2},{"n":"Butteredham","k":"w","r":"loser","s":2}]'),
      ('2023-06-16', 9, '[{"n":"Daware","k":"w","r":"winner","s":1},{"n":"Clorox","k":"w","r":"winner","s":1},{"n":"Charlie","k":"w","r":"winner","s":1},{"n":"Coolbro","k":"w","r":"loser","s":2},{"n":"Butteredham","k":"w","r":"loser","s":2},{"n":"Bonesy","k":"w","r":"loser","s":2}]'),
      ('2023-06-30', 4, '[{"n":"Meeks","k":"w","r":"loser","s":1},{"n":"PigPoacher","k":"w","r":"loser","s":1},{"n":"Scrubing","k":"w","r":"winner","s":2},{"n":"Daware","k":"w","r":"winner","s":2}]'),
      ('2023-06-30', 5, '[{"n":"GnarCandy","k":"w","r":"winner","s":1},{"n":"Sweets","k":"w","r":"winner","s":1},{"n":"The Swamp Sisters","k":"t","r":"loser","s":2}]'),
      ('2023-07-07', 1, '[{"n":"Reach for the Ropes","k":"t","r":"loser","s":1},{"n":"Dynamic Duo","k":"t","r":"winner","s":2}]'),
      ('2023-07-07', 8, '[{"n":"Terran","k":"w","r":"winner","s":1},{"n":"Aendi","k":"w","r":"winner","s":1},{"n":"The Pixies","k":"t","r":"loser","s":2}]'),
      ('2023-07-14', 1, '[{"n":"Mining Off Camera","k":"t","r":"loser","s":1},{"n":"Capn and the Willie","k":"t","r":"winner","s":2}]'),
      ('2023-07-21', 5, '[{"n":"The Tribe","k":"t","r":"loser","s":1},{"n":"Mining Off Camera","k":"t","r":"winner","s":2}]'),
      ('2023-07-21', 8, '[{"n":"Dynamic Duo","k":"t","r":"winner","s":1},{"n":"Brick Shit House","k":"t","r":"loser","s":2}]'),
      ('2023-09-22', 7, '[{"n":"Slapjax","k":"w","r":"winner","s":1},{"n":"Clorox","k":"w","r":"loser","s":2}]'),
      ('2023-10-06', 2, '[{"n":"Meeks","k":"w","r":"winner","s":1},{"n":"FTB","k":"w","r":"loser","s":2}]'),
      ('2023-12-22', 9, '[{"n":"Illuminathotties","k":"x","r":"winner","s":1},{"n":"Gothicc","k":"t","r":"loser","s":2},{"n":"Skittles","k":"t","r":"loser","s":2}]'),
      ('2024-01-26', 1, '[{"n":"Izzy","k":"w","r":"winner","s":1},{"n":"Bonesy","k":"w","r":"winner","s":1},{"n":"Aleister Black","k":"x","r":"loser","s":2},{"n":"Sasha Banks","k":"w","r":"loser","s":2}]'),
      ('2024-01-26', 8, '[{"n":"Buddyholland","k":"w","r":"winner","s":1},{"n":"Bianca Belair","k":"w","r":"loser","s":2}]'),
      ('2024-03-15', 8, '[{"n":"HarrisonClyde","k":"w","r":"loser","s":1},{"n":"Meeks","k":"w","r":"loser","s":1},{"n":"Kane","k":"w","r":"winner","s":2},{"n":"PigPoacher","k":"w","r":"winner","s":2}]'),
      ('2024-03-22', 7, '[{"n":"Aendi","k":"w","r":"winner","s":1},{"n":"Celduiin","k":"w","r":"winner","s":1},{"n":"Buddyholland","k":"w","r":"loser","s":2},{"n":"Terran","k":"w","r":"loser","s":2}]'),
      ('2024-03-22', 9, '[{"n":"Bonesy","k":"w","r":"loser","s":1},{"n":"Batman","k":"w","r":"loser","s":1},{"n":"Jim Carrey","k":"x","r":"winner","s":2},{"n":"Two Face","k":"x","r":"winner","s":2}]'),
      ('2024-04-19', 3, '[{"n":"Uncle Vac","k":"w","r":"winner","s":1},{"n":"Buddyholland","k":"w","r":"winner","s":1},{"n":"Daware","k":"w","r":"loser","s":2},{"n":"Pasta","k":"w","r":"loser","s":2}]'),
      ('2024-05-03', 8, '[{"n":"Terran","k":"w","r":"loser","s":1},{"n":"Pyropixie","k":"w","r":"loser","s":1},{"n":"Speczii","k":"w","r":"loser","s":2},{"n":"ChelBeCool","k":"w","r":"winner","s":2}]'),
      ('2024-05-31', 3, '[{"n":"Ranger Dino Thunder","k":"x","r":"winner","s":1},{"n":"HarrisonClyde","k":"w","r":"winner","s":1},{"n":"S & S Express","k":"t","r":"loser","s":2}]'),
      ('2024-05-31', 7, '[{"n":"Ruric","k":"w","r":"loser","s":1},{"n":"Sweets","k":"w","r":"loser","s":1},{"n":"Daware","k":"w","r":"winner","s":2},{"n":"Pasta","k":"w","r":"winner","s":2}]'),
      ('2024-06-07', 8, '[{"n":"Daware","k":"w","r":"winner","s":1},{"n":"Uncle Vac","k":"w","r":"winner","s":1},{"n":"LA Knight","k":"w","r":"loser","s":2},{"n":"Ruric","k":"w","r":"loser","s":2}]'),
      ('2024-06-14', 11, '[{"n":"Potassium","k":"w","r":"loser","s":1},{"n":"Retro","k":"w","r":"loser","s":1},{"n":"Bubba Ray","k":"x","r":"winner","s":2},{"n":"Devon","k":"x","r":"winner","s":2}]'),
      ('2024-07-19', 9, '[{"n":"Ruric","k":"w","r":"loser","s":1},{"n":"Dorian","k":"w","r":"loser","s":1},{"n":"Daware","k":"w","r":"winner","s":2},{"n":"CM Punk","k":"x","r":"winner","s":2}]'),
      ('2024-10-18', 8, '[{"n":"Gunther","k":"x","r":"winner","s":1},{"n":"Nia Jax","k":"w","r":"winner","s":1},{"n":"ChelBeCool","k":"w","r":"loser","s":2},{"n":"Ruric","k":"w","r":"loser","s":2}]'),
      ('2024-10-25', 5, '[{"n":"Hell''s Kitchen","k":"t","r":"loser","s":1},{"n":"Bonesy","k":"w","r":"winner","s":2},{"n":"Rhonda Rousey","k":"x","r":"winner","s":2}]'),
      ('2024-11-15', 3, '[{"n":"Blazars","k":"w","r":"loser","s":1},{"n":"Strawberry","k":"w","r":"loser","s":1},{"n":"Clorox","k":"w","r":"winner","s":2},{"n":"YourLocalGoblin","k":"w","r":"winner","s":2}]'),
      ('2024-11-22', 8, '[{"n":"Terran","k":"w","r":"loser","s":1},{"n":"Roxanne Perez","k":"x","r":"loser","s":1},{"n":"Speczii","k":"w","r":"winner","s":2},{"n":"ChelBeCool","k":"w","r":"winner","s":2}]'),
      ('2024-11-29', 10, '[{"n":"Mia Goth","k":"w","r":"loser","s":1},{"n":"GnarCandy","k":"w","r":"loser","s":1},{"n":"Sweets","k":"w","r":"loser","s":1},{"n":"Rhea Ripley","k":"w","r":"loser","s":1},{"n":"Skittles","k":"t","r":"winner","s":2},{"n":"Pyropixie","k":"w","r":"loser","s":2}]'),
      ('2024-11-29', 14, '[{"n":"Ando","k":"w","r":"loser","s":1},{"n":"FTB","k":"w","r":"loser","s":1},{"n":"Madman Yamamoto","k":"x","r":"loser","s":1},{"n":"Matt Lowenberg","k":"x","r":"loser","s":1},{"n":"Daware","k":"w","r":"winner","s":2},{"n":"Ruric","k":"w","r":"winner","s":2},{"n":"HarrisonClyde","k":"w","r":"winner","s":2},{"n":"Uncle Vac","k":"w","r":"winner","s":2}]'),
      ('2024-12-06', 1, '[{"n":"Blazars","k":"w","r":"winner","s":1},{"n":"Pepsi Man","k":"w","r":"winner","s":1},{"n":"S & S Express","k":"t","r":"loser","s":2}]'),
      ('2024-12-13', 6, '[{"n":"Izzy Buddyholland","k":"x","r":"loser","s":1}]'),
      ('2025-01-17', 6, '[{"n":"Ruric","k":"w","r":"loser","s":1},{"n":"Dorian","k":"w","r":"loser","s":1},{"n":"S & S Express","k":"t","r":"winner","s":2}]'),
      ('2025-01-24', 1, '[{"n":"LMW","k":"w","r":"loser","s":1},{"n":"Parker","k":"w","r":"loser","s":1},{"n":"Blazars","k":"w","r":"winner","s":2},{"n":"Pepsi Man","k":"w","r":"winner","s":2}]'),
      ('2025-02-28', 6, '[{"n":"Skeem","k":"w","r":"winner","s":1},{"n":"Skunglee","k":"w","r":"winner","s":1},{"n":"PigPoacher","k":"w","r":"winner","s":1},{"n":"Uncle Howdy","k":"x","r":"loser","s":2},{"n":"Dexter Lumis","k":"w","r":"loser","s":2},{"n":"Joe Gacy","k":"x","r":"loser","s":2}]'),
      ('2025-02-28', 10, '[{"n":"Drew McIntyre","k":"w","r":"winner","s":1},{"n":"Buddyholland","k":"w","r":"winner","s":1},{"n":"Naomi","k":"w","r":"loser","s":2},{"n":"Jimmy Uso","k":"w","r":"loser","s":2}]'),
      ('2025-03-07', 7, '[{"n":"Terran","k":"w","r":"winner","s":1},{"n":"Pyropixie","k":"w","r":"winner","s":1},{"n":"Buddyholland","k":"w","r":"loser","s":2},{"n":"Speczii","k":"w","r":"loser","s":2}]'),
      ('2025-03-21', 1, '[{"n":"LMW","k":"w","r":"loser","s":1},{"n":"Parker","k":"w","r":"loser","s":1},{"n":"Christian","k":"w","r":"winner","s":2},{"n":"Christian","k":"w","r":"winner","s":2},{"n":"LolJakes","k":"w","r":"winner","s":2}]'),
      ('2025-03-28', 6, '[{"n":"The Fallen","k":"t","r":"winner","s":1},{"n":"Skunglee","k":"w","r":"loser","s":2},{"n":"PigPoacher","k":"w","r":"loser","s":2}]'),
      ('2025-04-18', 6, '[{"n":"HarrisonClyde","k":"w","r":"loser","s":1},{"n":"ChelBeCool","k":"w","r":"loser","s":1},{"n":"Speczii","k":"w","r":"winner","s":2},{"n":"Dr Phil","k":"x","r":"winner","s":2}]'),
      ('2025-05-30', 8, '[{"n":"Blazars","k":"w","r":"winner","s":1},{"n":"Nicotine","k":"w","r":"winner","s":1},{"n":"The Fallen","k":"t","r":"loser","s":2},{"n":"S & S Express","k":"t","r":"loser","s":3}]'),
      ('2025-06-27', 7, '[{"n":"Sossa","k":"w","r":"loser","s":1},{"n":"Zeke","k":"w","r":"loser","s":1},{"n":"S & S Express","k":"t","r":"winner","s":2}]'),
      ('2025-10-24', 9, '[{"n":"Buddyholland","k":"w","r":"winner","s":1},{"n":"Masked Man","k":"x","r":"loser","s":2}]'),
      ('2025-10-31', 5, '[{"n":"Bonesy","k":"w","r":"winner","s":1},{"n":"Potassium","k":"w","r":"winner","s":1},{"n":"John Cena","k":"w","r":"loser","s":2},{"n":"R-Truth","k":"w","r":"loser","s":2}]'),
      ('2025-10-31', 11, '[{"n":"Buddyholland","k":"w","r":"winner","s":1},{"n":"Uncle Vac","k":"w","r":"winner","s":1},{"n":"Aendi","k":"w","r":"loser","s":2},{"n":"Jeffy","k":"x","r":"loser","s":2}]'),
      ('2025-11-28', 10, '[{"n":"HarrisonClyde","k":"w","r":"loser","s":1},{"n":"Uncle Vac","k":"w","r":"loser","s":1},{"n":"ChelBeCool","k":"w","r":"loser","s":1},{"n":"Buddyholland","k":"w","r":"loser","s":1},{"n":"Daware","k":"w","r":"winner","s":2},{"n":"Clorox","k":"w","r":"winner","s":2},{"n":"Jeffy","k":"x","r":"winner","s":2},{"n":"Aendi","k":"w","r":"winner","s":2}]'),
      ('2026-01-09', 10, '[{"n":"HarrisonClyde","k":"w","r":"loser","s":1},{"n":"Buddyholland","k":"w","r":"winner","s":2}]'),
      ('2026-01-16', 1, '[{"n":"The Nut House","k":"t","r":"winner","s":1},{"n":"Terran","k":"w","r":"loser","s":2},{"n":"Buddyholland","k":"w","r":"loser","s":2}]'),
      ('2026-02-27', 1, '[{"n":"S & S Express","k":"t","r":"winner","s":1},{"n":"Buddyholland","k":"w","r":"loser","s":2},{"n":"Uncle Vac","k":"w","r":"loser","s":2}]'),
      ('2026-03-20', 9, '[{"n":"Aendi","k":"w","r":"winner","s":1},{"n":"Slaghammers","k":"w","r":"winner","s":1},{"n":"Buddy and Vac","k":"t","r":"loser","s":2}]')
    ) as t(show_date, match_no, parts)
  loop
    select count(*) into v_n from public.shows where show_date = r.show_date::date;
    if v_n <> 1 then raise exception 'Expected exactly one show on %, found %', r.show_date, v_n; end if;

    select m.id into v_match
    from public.matches m join public.shows s on s.id = m.show_id
    where s.show_date = r.show_date::date and m.match_number = r.match_no;
    if v_match is null then raise exception 'No match % on %', r.match_no, r.show_date; end if;

    -- already has people (earlier run, or filled by hand)
    if exists (select 1 from public.match_participants where match_id = v_match) then
      v_skip := v_skip + 1; continue;
    end if;

    for p in select * from jsonb_array_elements(r.parts) loop
      if p->>'k' = 'x' then
        insert into public.match_participants (match_id, write_in_name, result, side)
        values (v_match, p->>'n', p->>'r', (p->>'s')::smallint);
      else
        if p->>'k' = 't' then
          select count(*) into v_n from public.teams where lower(name) = lower(p->>'n');
          if v_n <> 1 then raise exception 'Team "%" matched % rows', p->>'n', v_n; end if;
          select id into v_id from public.teams where lower(name) = lower(p->>'n');
          insert into public.match_participants (match_id, team_id, result, side)
          values (v_match, v_id, p->>'r', (p->>'s')::smallint);
        else
          select count(*) into v_n from public.wrestlers where lower(name) = lower(p->>'n');
          if v_n <> 1 then raise exception 'Wrestler "%" matched % rows', p->>'n', v_n; end if;
          select id into v_id from public.wrestlers where lower(name) = lower(p->>'n');
          insert into public.match_participants (match_id, wrestler_id, result, side)
          values (v_match, v_id, p->>'r', (p->>'s')::smallint);
        end if;
      end if;
    end loop;
    v_done := v_done + 1;
  end loop;
  raise notice 'Filled % matches, skipped % that already had people', v_done, v_skip;
end $$;

-- Check: matches that still have nobody booked. Expect only the 3 future 'Singles' placeholders.
select s.show_date, m.match_number, m.match_type
from public.matches m join public.shows s on s.id = m.show_id
where not exists (select 1 from public.match_participants p where p.match_id = m.id)
order by s.show_date, m.match_number;

commit;
