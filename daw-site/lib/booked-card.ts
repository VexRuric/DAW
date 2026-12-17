// How a booked match is drawn on the Show Booker card, so a 2-person match and a
// 30-person Rumble both stay readable. Pure functions, no React.

/** full: big portrait + full name · compact: medium portrait + first name · mini: small portrait + first name · stack: overlapped faces + "+N" */
export type Tier = 'full' | 'compact' | 'mini' | 'stack'
export interface CardLayout {
  /** versus: one block on the left, one on the right. sides: 3+ teams of 2 or more, each its own block with VS between (2v2v2). field: everyone in one row or grid (free-for-alls). */
  mode: 'versus' | 'sides' | 'field'
  tier: Tier
}

/** Faces shown in a stack before the "+N" button. */
export const STACK_VISIBLE = 6

/** `sideSizes` is the number of entrants on each side, in card order. */
export function layoutFor(sideSizes: number[]): CardLayout {
  const sizes = sideSizes.filter(n => n > 0)
  if (sizes.length === 2) {
    const biggest = Math.max(...sizes)
    return { mode: 'versus', tier: biggest <= 2 ? 'full' : biggest <= 4 ? 'compact' : biggest <= 8 ? 'mini' : 'stack' }
  }
  const total = sizes.reduce((a, b) => a + b, 0)
  if (sizes.length > 2 && Math.max(...sizes) > 1) return { mode: 'sides', tier: total <= 8 ? 'compact' : 'mini' }
  return { mode: 'field', tier: total <= 4 ? 'full' : total <= 8 ? 'compact' : 'stack' }
}

/** "Rick Flair" -> "Rick". Short names pass through; very long single names are trimmed. */
export function firstName(name: string): string {
  const first = name.trim().split(/\s+/)[0] ?? ''
  return first.length > 12 ? `${first.slice(0, 11)}…` : first
}

/** Initials for a missing portrait: up to two letters. */
export function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return '?'
  return (parts.length === 1 ? parts[0].slice(0, 2) : parts[0][0] + parts[parts.length - 1][0]).toUpperCase()
}
