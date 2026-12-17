// Who won, lost or drew. Shared by the Results Entry preview and both save buttons.

import { getParticipantsPerSide } from './match-format.ts'

/** Value of the winner field for a draw. '' means nothing has been picked yet. */
export const DRAW = 'draw'

export type Result = 'winner' | 'loser' | 'draw'
export interface Entrant { mp_id: string; wrestler_id: string | null; team_id: string | null; result?: string | null; side?: number | null }
export interface Membership { teamId: string; wrestlerId: string }

/** Rows in booked order: by stored side, with anyone added later at the end. */
export function bySide<T extends { side?: number | null }>(rows: T[]): T[] {
  return [...rows].sort((a, b) => (a.side ?? Infinity) - (b.side ?? Infinity))
}

/** Side number for each wrestler position in a match of `count` wrestlers. */
export function sideNumbers(matchType: string, count: number): number[] {
  return getParticipantsPerSide(matchType, count).flatMap((size, i) => Array<number>(size).fill(i + 1))
}

/** The sides of a match. Stored sides win; older rows without them are split by their order. */
export function groupSides<T extends Entrant>(wrestlers: T[], matchType: string): T[][] {
  if (wrestlers.some(p => p.side)) {
    const numbers = [...new Set(wrestlers.flatMap(p => p.side ? [p.side] : []))].sort((a, b) => a - b)
    return numbers.map(n => wrestlers.filter(p => p.side === n))
  }
  // Teams with no stored sides (older rows): each team is one side, not a pair to split
  if (wrestlers.length > 0 && wrestlers.every(p => p.team_id)) return wrestlers.map(p => [p])
  let start = 0
  return getParticipantsPerSide(matchType, wrestlers.length).map(size => wrestlers.slice(start, start += size))
}

/** The side that is short a wrestler, so a replacement joins it. Null for a run-in. */
export function openSide(participants: Entrant[], matchType: string): number | null {
  const wrestlers = participants.filter(p => !p.team_id)
  if (!wrestlers.some(p => p.side)) return null
  const sizes = getParticipantsPerSide(matchType, wrestlers.length + 1)
  const i = sizes.findIndex((size, n) => wrestlers.filter(p => p.side === n + 1).length < size)
  return i < 0 ? null : i + 1
}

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
    const isMember = inSet(membersOf(pickedFaction.team_id))
    const onSide = (p: Entrant) => !!pickedFaction.side && p.side === pickedFaction.side
    for (const p of wrestlers.filter(p => isMember(p) || onSide(p))) out[p.mp_id] = 'winner'
    return out
  }

  const side = groupSides(wrestlers, matchType).find(members => members.some(p => p.mp_id === winner))
  // Someone added beyond the booked sides (run-in, cash-in) wins alone
  const winners = side ?? wrestlers.filter(p => p.mp_id === winner)
  for (const p of winners) out[p.mp_id] = 'winner'
  for (const f of factions) if (winners.some(inSet(membersOf(f.team_id))) || (!!f.side && winners.some(p => p.side === f.side))) out[f.mp_id] = 'winner'
  return out
}

/** The winner field for a match as it is stored now. */
export function initialWinner(participants: Entrant[], isDraw: boolean): string {
  const won = participants.find(p => p.result === 'winner' && !p.team_id) ?? participants.find(p => p.result === 'winner')
  if (won) return won.mp_id
  return isDraw || participants.some(p => p.result === 'draw') ? DRAW : ''
}
