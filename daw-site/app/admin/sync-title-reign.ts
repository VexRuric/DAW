import { supabase } from '@/lib/supabase'

// Move (or retain) a championship based on a title match's recorded winner.
// Idempotent per match: re-saving first undoes this match's previous effect, then re-applies.
export async function syncTitleReign(matchId: string, showDate: string) {
  const { data: m, error: matchErr } = await supabase
    .from('matches')
    .select('id, is_title_match, title_id, match_participants(wrestler_id, team_id, result)')
    .eq('id', matchId).single()
  if (matchErr) throw matchErr
  if (!m?.is_title_match || !m.title_id) return
  const titleId = m.title_id as string

  // Don't rewrite history if the title has already changed hands after this show
  const { data: later, error: laterErr } = await supabase.from('title_reigns').select('id')
    .eq('title_id', titleId).gt('won_date', showDate)
    .or(`won_at_match_id.is.null,won_at_match_id.neq.${matchId}`).limit(1)
  if (laterErr) throw laterErr
  if (later && later.length > 0) return

  // Undo anything this match did previously
  const { error: deleteErr } = await supabase.from('title_reigns').delete().eq('won_at_match_id', matchId)
  if (deleteErr) throw deleteErr
  const { error: reopenErr } = await supabase.from('title_reigns').update({ lost_date: null, lost_at_match_id: null }).eq('lost_at_match_id', matchId)
  if (reopenErr) throw reopenErr

  const winners = ((m.match_participants ?? []) as { wrestler_id: string | null; team_id: string | null; result: string }[])
    .filter(p => p.result === 'winner')
  const teamId = winners.find(p => p.team_id)?.team_id ?? null
  const wrestlerIds = winners.map(p => p.wrestler_id).filter((id): id is string => !!id)
  if (!teamId && wrestlerIds.length === 0) return // draw, no result, or write-in winner

  const { data: current, error: currentErr } = await supabase.from('title_reigns')
    .select('id, holder_wrestler_id, holder_wrestler_id_2, holder_team_id')
    .eq('title_id', titleId).is('lost_date', null).limit(1)
  if (currentErr) throw currentErr
  const cur = current?.[0]
  // Retained (#ANDSTILL): the existing reign is left untouched so its won date and
  // days held keep counting from when the title was first won.
  let retained = false
  if (cur?.holder_team_id) {
    if (teamId) {
      retained = cur.holder_team_id === teamId
    } else {
      // Faction champions defending with only their members listed on the card
      const { data: mem } = await supabase.from('team_memberships').select('wrestler_id').eq('team_id', cur.holder_team_id)
      const memberIds = new Set((mem ?? []).map((r: { wrestler_id: string }) => r.wrestler_id))
      retained = wrestlerIds.length > 0 && wrestlerIds.every(id => memberIds.has(id))
    }
  } else if (cur) {
    // Wrestler champions (solo or co-holders) retain if they're among the winners —
    // including when they now defend as a faction (e.g. partners who later formed a team)
    retained = wrestlerIds.includes(cur.holder_wrestler_id ?? '')
      && (!cur.holder_wrestler_id_2 || wrestlerIds.includes(cur.holder_wrestler_id_2))
  }
  if (retained) return

  // Insert the new reign before closing the old one, so a failed insert never leaves
  // the title without a champion. Team reigns also record the members who won
  // (sql/migration_team_title_members.sql).
  const { data: prev } = await supabase.from('title_reigns').select('reign_number').eq('title_id', titleId).order('reign_number', { ascending: false }).limit(1)
  const base = { title_id: titleId, won_date: showDate, won_at_match_id: matchId, reign_number: ((prev?.[0]?.reign_number ?? 0) as number) + 1 }
  const members = { holder_wrestler_id: wrestlerIds[0] ?? null, holder_wrestler_id_2: wrestlerIds[1] ?? null }
  let { error: insertErr } = await supabase.from('title_reigns').insert({ ...base, holder_team_id: teamId, ...members })
  if (insertErr?.code === '23514' && teamId) {
    // Database still has the old team-OR-wrestler constraint — save the team alone
    ;({ error: insertErr } = await supabase.from('title_reigns').insert({ ...base, holder_team_id: teamId }))
  }
  if (insertErr) throw insertErr
  if (cur) {
    const { error } = await supabase.from('title_reigns').update({ lost_date: showDate, lost_at_match_id: matchId }).eq('id', cur.id)
    if (error) throw error
  }
}
