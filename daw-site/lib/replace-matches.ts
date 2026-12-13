// Rebuilds a show's matchcard without deleting the old one until the new one is fully written.

import type { SupabaseClient } from '@supabase/supabase-js'

interface OldMatch { id: string; match_number: number; is_draw: boolean; match_participants: { result: string }[] }

export async function replaceMatches(db: SupabaseClient, showId: string, writeCard: () => Promise<void>) {
  const { data, error } = await db.from('matches')
    .select('id, match_number, is_draw, match_participants(result)').eq('show_id', showId)
  if (error) throw error
  const old = (data ?? []) as OldMatch[]
  if (old.some(m => m.is_draw || m.match_participants.some(p => p.result === 'winner' || p.result === 'draw'))) {
    throw new Error('Results have already been entered for this show. Use Results Entry to manage this matchcard.')
  }

  const renumber = async (id: string, match_number: number) => {
    const { error } = await db.from('matches').update({ match_number }).eq('id', id)
    if (error) throw error
  }
  const oldIds = old.map(m => m.id)
  try {
    // (show_id, match_number) is unique, so park the old rows on numbers no card uses
    const park = Math.floor(Date.now() / 1000)
    for (const [i, m] of old.entries()) await renumber(m.id, -(park + i))
    await writeCard()
    if (oldIds.length) {
      const { error } = await db.from('matches').delete().in('id', oldIds) // participants cascade
      if (error) throw error
    }
  } catch (e) {
    const partial = db.from('matches').delete().eq('show_id', showId)
    await (oldIds.length ? partial.not('id', 'in', `(${oldIds.join(',')})`) : partial)
    for (const m of old) await renumber(m.id, m.match_number)
    throw e
  }
}
