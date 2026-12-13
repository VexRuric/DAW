// Who won, lost or drew. Shared by the Results Entry preview and both save buttons.

import { getParticipantsPerSide } from './match-format.ts'

/** Value of the winner field for a draw. '' means nothing has been picked yet. */
export const DRAW = 'draw'

export type Result = 'winner' | 'loser' | 'draw'
export interface Entrant { mp_id: string; wrestler_id: string | null; team_id: string | null; result?: string | null }
export interface Membership { teamId: string; wrestlerId: string }

/** Result per participant row id. Empty when nothing is picked. */
export function computeResults(participants: Entrant[], matchType: string, winner: string, memberships: Membership[]): Record<string, Result> {
  const out: Record<string, Result> = {}
  if (!winner) return out
  for (const p of participants) out[p.mp_id] = winner === DRAW ? 'draw' : 'loser'
  if (winner === DRAW) return out

  const wrestlers = participants.filter(p => !p.team_id)
  const factions = participants.filter(p => p.team_id)
  const membersOf = (teamId: string | null) => new Set(memberships.filter(m => m.teamId === teamId).map(m => m.wrestlerId))
  const inSet = (set: Set<string>) => (p: Entrant) => !!p.wrestler_id && set.has(p.wrestler_id)

  const pickedFaction = factions.find(f => f.mp_id === winner)
  if (pickedFaction) {
    out[pickedFaction.mp_id] = 'winner'
    for (const p of wrestlers.filter(inSet(membersOf(pickedFaction.team_id)))) out[p.mp_id] = 'winner'
    return out
  }

  let start = 0
  let side: Entrant[] | undefined
  for (const size of getParticipantsPerSide(matchType, wrestlers.length)) {
    const members = wrestlers.slice(start, start + size)
    if (members.some(p => p.mp_id === winner)) side = members
    start += size
  }
  // Someone added beyond the booked sides (run-in, cash-in) wins alone
  const winners = side ?? wrestlers.filter(p => p.mp_id === winner)
  for (const p of winners) out[p.mp_id] = 'winner'
  for (const f of factions) if (winners.some(inSet(membersOf(f.team_id)))) out[f.mp_id] = 'winner'
  return out
}

/** The winner field for a match as it is stored now. */
export function initialWinner(participants: Entrant[], isDraw: boolean): string {
  const won = participants.find(p => p.result === 'winner' && !p.team_id) ?? participants.find(p => p.result === 'winner')
  if (won) return won.mp_id
  return isDraw || participants.some(p => p.result === 'draw') ? DRAW : ''
}
