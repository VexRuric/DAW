// Writes to match_participants that include `side`. Until sql/migration_participant_side.sql
// has been run the column doesn't exist, so the write is retried without it.

import type { SupabaseClient } from '@supabase/supabase-js'

const MISSING_COLUMN = 'PGRST204'

export async function insertParticipant(db: SupabaseClient, row: Record<string, unknown>) {
  const insert = (values: Record<string, unknown>) => db.from('match_participants').insert(values).select('id').single()
  const res = await insert(row)
  if (res.error?.code !== MISSING_COLUMN) return res
  const rest = { ...row }
  delete rest.side
  return insert(rest)
}

export async function setSide(db: SupabaseClient, id: string, side: number) {
  const { error } = await db.from('match_participants').update({ side }).eq('id', id)
  if (error && error.code !== MISSING_COLUMN) throw error
}
