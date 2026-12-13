-- Past-tense headline and excerpt templates, matching the fallbacks in daw-site/lib/match-news.ts.
-- Fixes non-title wins reading as "Dethroned" and "Championship Champion".
-- Only rows still holding the old default text are changed; your own edits are left alone.
-- Run in the Supabase SQL editor. Safe to re-run.

begin;

update public.news_templates set template = '{winner} Captured The {title}'
  where category = 'andnew_headline' and template = '{winner} Captures The {title}';

update public.news_templates set template = 'New Champion: {winner} Dethroned {loser} For The {title}'
  where category = 'andnew_headline' and template = 'New Champion: {winner} Dethrones {loser} For The {title}';

update public.news_templates set template = '{loser} Fell! {winner} Won The {title}'
  where category = 'andnew_headline' and template = '{loser} Falls! {winner} Is The New {title} Champion';

update public.news_templates set template = '{winner} Struck Gold — Won The {title}'
  where category = 'andnew_headline' and template = '{winner} Strikes Gold — New {title} Champion';

update public.news_templates set template = '{winner} Retained The {title}'
  where category = 'andstill_headline' and template = '{winner} Retains The {title}';

update public.news_templates set template = 'And Still! {winner} Defended The {title} Over {loser}'
  where category = 'andstill_headline' and template = 'And Still! {winner} Defends The {title} Over {loser}';

update public.news_templates set template = '{winner} Kept The {title} — {loser} Fell Short'
  where category = 'andstill_headline' and template = '{winner} Keeps The {title} — {loser} Falls Short';

update public.news_templates set template = '{loser} Could Not Dethrone {winner} For The {title}'
  where category = 'andstill_headline' and template = '{loser} Cannot Dethrone {winner} — Still Your {title} Champion';

update public.news_templates set template = '{winner} Picked Up The Win Over {loser}'
  where category = 'winner_headline' and template = '{winner} Picks Up The Win Over {loser}';

update public.news_templates set template = '{loser} Met Their End Against {winner}'
  where category = 'winner_headline' and template = '{loser} Meets Their End Against {winner}';

update public.news_templates set template = '{winner} Victorious Over {loser}'
  where category = 'winner_headline' and template = '{winner} Victorious — {loser} Dethroned';

update public.news_templates set template = '{winner} Dominated — {loser} Left In The Dust'
  where category = 'winner_headline' and template = '{winner} Remains Dominant — {loser} Left In The Dust';

update public.news_templates set template = '{winner} captured the {title} in a {match_type}, defeating {loser}.'
  where category = 'andnew_excerpt' and template = '{winner} captures the {title} in a {match_type}, defeating {loser}.';

update public.news_templates set template = 'In a stunning {match_type}, {winner} dethroned {loser} to claim the {title}.'
  where category = 'andnew_excerpt' and template = 'In a stunning {match_type}, {winner} dethrones {loser} to claim the {title}.';

update public.news_templates set template = '{loser} could not hold on as {winner} emerged from a {match_type} with the {title}.'
  where category = 'andnew_excerpt' and template = '{loser} could not hold on as {winner} emerges from a {match_type} as the new {title} champion.';

update public.news_templates set template = 'History is made — {winner} pinned {loser} in a {match_type} to win the {title}.'
  where category = 'andnew_excerpt' and template = 'History is made — {winner} pins {loser} in a {match_type} to win the {title}.';

update public.news_templates set template = '{winner} successfully defended the {title} against {loser} in a {match_type}.'
  where category = 'andstill_excerpt' and template = '{winner} successfully defends the {title} against {loser} in a {match_type}.';

update public.news_templates set template = '{loser} came close, but {winner} held on to the {title} after a {match_type}.'
  where category = 'andstill_excerpt' and template = '{loser} came close, but {winner} proves why they are still {title} champion after a {match_type}.';

update public.news_templates set template = 'No title change — {winner} survived a {match_type} with {loser} to retain the {title}.'
  where category = 'andstill_excerpt' and template = 'No title change tonight — {winner} survives a {match_type} with {loser} to retain the {title}.';

update public.news_templates set template = '{winner} answered the challenge in a {match_type}, turning back {loser} to keep the {title}.'
  where category = 'andstill_excerpt' and template = '{winner} answers the challenge in a {match_type}, turning back {loser} to remain {title} champion.';

update public.news_templates set template = '{winner} picked up the win over {loser} in a {match_type}.'
  where category = 'winner_excerpt' and template = '{winner} picks up the win over {loser} in a {match_type}.';

update public.news_templates set template = '{loser} could not handle the pressure as {winner} got the victory in a {match_type}.'
  where category = 'winner_excerpt' and template = '{loser} cannot handle the pressure as {winner} gets the victory in a {match_type}.';

update public.news_templates set template = 'A hard-fought {match_type} ended with {winner} standing tall over {loser}.'
  where category = 'winner_excerpt' and template = 'A hard-fought {match_type} ends with {winner} standing tall over {loser}.';

update public.news_templates set template = '{winner} got it done in a {match_type}, leaving {loser} behind.'
  where category = 'winner_excerpt' and template = '{winner} gets it done in a {match_type}, leaving {loser} behind.';

commit;
