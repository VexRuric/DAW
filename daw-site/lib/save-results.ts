// Saves one match from Results Entry. Every write is checked, so a failure is never reported as saved.

import type { SupabaseClient } from '@supabase/supabase-js'
import { computeResults, DRAW, type Entrant, type Membership } from './results.ts'

export interface MatchEntry { winner_mp_id: string; defeat_type: string; rating: string; notes: string; add_to_story_board: boolean; cash_in_title_id: string }
export interface FineDraft { id?: string; wrestler_id: string | null; team_id: string | null; amount: string; reason: string }

/** True when nothing was entered for the match, so "Submit All" leaves it alone. */
export function isBlank(form: MatchEntry, fines: FineDraft[]) {
  return !form.winner_mp_id && !form.defeat_type && !form.rating && !form.notes.trim() && !form.cash_in_title_id && fines.every(f => f.id)
}

async function check(query: PromiseLike<{ error: unknown }>) {
  const { error } = await query
  if (error) throw error
}

export async function saveMatchResult({ db, show, match, form, fines, memberships, syncTitle, onFineSaved }: {
  db: SupabaseClient
  show: { id: string; name: string; show_date: string }
  match: { id: string; match_number: number; match_type: string; is_title_match: boolean; participants: Entrant[] }
  form: MatchEntry
  fines: FineDraft[]
  memberships: Membership[]
  syncTitle: (matchId: string, showDate: string) => Promise<void>
  onFineSaved: (index: number, id: string) => void
}) {
  const results = computeResults(match.participants, match.match_type, form.winner_mp_id, memberships)
  for (const [id, result] of Object.entries(results)) {
    await check(db.from('match_participants').update({ result }).eq('id', id))
  }

  await check(db.from('matches').update({
    defeat_type: form.defeat_type || null,
    rating: form.rating ? parseFloat(form.rating) : null,
    notes: form.notes || null,
    // Left as stored when there is no new answer, so re-saving never clears them
    ...(form.winner_mp_id ? { is_draw: form.winner_mp_id === DRAW } : {}),
    ...(form.cash_in_title_id ? { mitb_cashin: true } : {}),
  }).eq('id', match.id))

  if (form.cash_in_title_id) {
    await check(db.from('title_reigns').update({ lost_date: show.show_date, cashed_in: true }).eq('title_id', form.cash_in_title_id).is('lost_date', null))
  }

  for (const [index, fine] of fines.entries()) {
    if (fine.id || (!fine.wrestler_id && !fine.team_id)) continue
    const { data, error } = await db.from('fines').insert({
      wrestler_id: fine.wrestler_id, team_id: fine.team_id, match_id: match.id, show_id: show.id,
      amount: parseInt(fine.amount) || 0, reason: fine.reason, issued_date: show.show_date,
    }).select('id').single()
    if (error) throw error
    onFineSaved(index, data.id) // recorded at once, so a later failure can't insert it twice
  }

  if (match.is_title_match && form.winner_mp_id) await syncTitle(match.id, show.show_date)

  if (form.add_to_story_board && form.notes.trim()) {
    await check(db.from('story_notes').insert({ note_type: 'angle', title: `${show.name} — Match ${match.match_number}`, body: form.notes.trim(), show_id: show.id }))
  }
}
