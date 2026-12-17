// Date maths for the Show Planner. Dates are plain YYYY-MM-DD strings handled in UTC,
// so a time zone or a daylight-saving change can never move a show to another day.

export type RepeatUnit = 'day' | 'week' | 'month'

export interface RepeatRule {
  start: string          // first date, YYYY-MM-DD
  unit: RepeatUnit
  every: number          // every N days / weeks / months (1 or more)
  weekdays: number[]     // 0 = Sunday .. 6 = Saturday; only used when unit is 'week'
  until: string          // last date allowed, inclusive
}

/** Hard cap on one batch, so a typo (daily for ten years) cannot create thousands of shows. */
export const MAX_OCCURRENCES = 60

const DAY_MS = 86_400_000

function toUtc(d: string): number {
  const [y, m, day] = d.split('-').map(Number)
  return Date.UTC(y, m - 1, day)
}
function fromUtc(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10)
}

export function addDays(d: string, n: number): string {
  return fromUtc(toUtc(d) + n * DAY_MS)
}
export function weekdayOf(d: string): number {
  return new Date(toUtc(d)).getUTCDay()
}
function daysInMonth(year: number, month0: number): number {
  return new Date(Date.UTC(year, month0 + 1, 0)).getUTCDate()
}

/** Every date the rule produces, oldest first, at most MAX_OCCURRENCES. */
export function occurrences(rule: RepeatRule): string[] {
  const every = Math.max(1, Math.floor(rule.every) || 1)
  const out: string[] = []
  if (!rule.start || !rule.until || rule.until < rule.start) return out

  if (rule.unit === 'day') {
    for (let d = rule.start; d <= rule.until && out.length < MAX_OCCURRENCES; d = addDays(d, every)) out.push(d)
    return out
  }

  if (rule.unit === 'week') {
    const days = new Set(rule.weekdays)
    if (days.size === 0) return out
    const startMs = toUtc(rule.start)
    // Weeks run Sunday to Saturday; "every 2 weeks" counts from the week the series starts in.
    const weekStart = startMs - weekdayOf(rule.start) * DAY_MS
    for (let d = rule.start; d <= rule.until && out.length < MAX_OCCURRENCES; d = addDays(d, 1)) {
      const weeksIn = Math.floor((toUtc(d) - weekStart) / (7 * DAY_MS))
      if (days.has(weekdayOf(d)) && weeksIn % every === 0) out.push(d)
    }
    return out
  }

  // month: the same day of the month as the start, shortened to the month's last day when needed
  const [sy, sm, sd] = rule.start.split('-').map(Number)
  for (let k = 0; out.length < MAX_OCCURRENCES; k++) {
    const monthIndex = sm - 1 + k * every
    const year = sy + Math.floor(monthIndex / 12)
    const month0 = ((monthIndex % 12) + 12) % 12
    const day = Math.min(sd, daysInMonth(year, month0))
    const d = fromUtc(Date.UTC(year, month0, day))
    if (d > rule.until) break
    out.push(d)
  }
  return out
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/** "Jan 5" style label for a YYYY-MM-DD date. */
export function shortDate(d: string): string {
  const [, m, day] = d.split('-').map(Number)
  return `${MONTHS[m - 1]} ${day}`
}

/** Name for one show in a repeating series, matching the existing "Name — Dec 18" convention. */
export function seriesShowName(base: string, date: string): string {
  return `${base.trim()} — ${shortDate(date)}`
}
