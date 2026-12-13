// Match result headlines/excerpts and participant helpers shared by the home page
// news grid and the shows page.

import { deriveHashtag } from './title-hashtag.ts'

export type TemplateMap = Record<string, string[]>

export function formatDateLong(dateStr: string) {
  return new Date(dateStr + 'T12:00:00').toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })
}

export function formatDateShortAbbr(dateStr: string) {
  return new Date(dateStr + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' }).toUpperCase()
}

export function participantName(p: any): string {
  return p.wrestlers?.name ?? p.teams?.name ?? p.write_in_name ?? 'Unknown'
}

export function participantImage(p: any): string | null {
  return p.wrestlers?.render_url ?? p.teams?.render_url ?? null
}

// Prefer an individual wrestler with a render image over a faction representative (team logo).
// Faction matches produce multiple winners: the faction rep (team_id set, wrestlers=null)
// AND individual members (wrestler_id set). Always show a person, not a logo.
export function winnerForImage(participants: any[]): any | null {
  const winners = (participants ?? []).filter((p: any) => p.result === 'winner')
  return winners.find((p: any) => p.wrestlers?.render_url)
    ?? winners.find((p: any) => p.wrestlers)
    ?? winners[0]
    ?? null
}

function hash(text: string): number {
  let h = 2166136261
  for (const c of text) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0
  return h
}

// Every show shuffles the templates differently, then its matches take them in turn, so none
// repeats until all have been used. Deterministic: a match reads the same on every page load.
function pick(pool: string[], seed: string, turn: number): string {
  const order = [...pool].sort((a, b) => hash(a + seed) - hash(b + seed))
  return order[turn % order.length]
}

function categoryOf(hashtag: string): 'andnew' | 'andstill' | 'winner' {
  return hashtag === 'ANDNEW' ? 'andnew' : hashtag === 'ANDSTILL' ? 'andstill' : 'winner'
}

/** Each decided match's place in line among the same kind of result on one show. Pass the show's matches in card order. */
export function rotationTurns(matches: any[], andNewIds: Set<string>, reignStarts?: Set<string>, showDate?: string): Map<string, number> {
  const turns = new Map<string, number>()
  const used: Record<string, number> = {}
  for (const match of matches) {
    if (!(match.match_participants ?? []).some((p: any) => p.result === 'winner')) continue
    const category = categoryOf(deriveHashtag(match, andNewIds, reignStarts, showDate))
    turns.set(match.id, used[category] ?? 0)
    used[category] = (used[category] ?? 0) + 1
  }
  return turns
}

function fillTemplate(tpl: string, tokens: Record<string, string>): string {
  return tpl.replace(/\{(\w+)\}/g, (_, k) => tokens[k] ?? `{${k}}`)
}

/** Active news_templates rows grouped by category. */
export function buildTemplateMap(rows: { category: string; template: string }[] | null): TemplateMap {
  const map: TemplateMap = {}
  for (const row of rows ?? []) (map[row.category] ??= []).push(row.template)
  return map
}

// Used when the admin hasn't added news_templates for a category.
// Past tense so one winner and a tag team both read correctly.
const FALLBACK_HEADLINES: TemplateMap = {
  andnew_headline: [
    '{winner} Captured The {title}',
    'New Champion: {winner} Dethroned {loser} For The {title}',
    '{loser} Fell! {winner} Won The {title}',
    '{winner} Struck Gold — Won The {title}',
  ],
  andstill_headline: [
    '{winner} Retained The {title}',
    'And Still! {winner} Defended The {title} Over {loser}',
    '{winner} Kept The {title} — {loser} Fell Short',
    '{loser} Could Not Dethrone {winner} For The {title}',
  ],
  winner_headline: [
    '{winner} Picked Up The Win Over {loser}',
    '{loser} Met Their End Against {winner}',
    '{winner} Victorious Over {loser}',
    '{winner} Dominated — {loser} Left In The Dust',
  ],
}

const FALLBACK_EXCERPTS: TemplateMap = {
  andnew_excerpt: [
    '{winner} captured the {title} in a {match_type}, defeating {loser}.',
    'In a stunning {match_type}, {winner} dethroned {loser} to claim the {title}.',
    '{loser} could not hold on as {winner} emerged from a {match_type} with the {title}.',
    'History is made — {winner} pinned {loser} in a {match_type} to win the {title}.',
  ],
  andstill_excerpt: [
    '{winner} successfully defended the {title} against {loser} in a {match_type}.',
    '{loser} came close, but {winner} held on to the {title} after a {match_type}.',
    'No title change — {winner} survived a {match_type} with {loser} to retain the {title}.',
    '{winner} answered the challenge in a {match_type}, turning back {loser} to keep the {title}.',
  ],
  winner_excerpt: [
    '{winner} picked up the win over {loser} in a {match_type}.',
    '{loser} could not handle the pressure as {winner} got the victory in a {match_type}.',
    'A hard-fought {match_type} ended with {winner} standing tall over {loser}.',
    '{winner} got it done in a {match_type}, leaving {loser} behind.',
  ],
}

/** Everyone with this result. A faction is named as the faction, not also as each member. */
function sideNames(participants: any[], result: 'winner' | 'loser' | 'draw'): string[] {
  const side = (participants ?? []).filter((p: any) => p.result === result)
  const factions = side.filter((p: any) => p.teams && !p.wrestlers)
  return [...new Set<string>((factions.length ? factions : side).map(participantName))]
}

export function winnerNames(participants: any[]): string {
  return sideNames(participants, 'winner').join(' & ')
}

// Some records only name the winner, so sentences about an opponent cannot be used for them.
const NO_LOSER_HEADLINES: TemplateMap = {
  andnew_headline: ['{winner} Captured The {title}'],
  andstill_headline: ['{winner} Retained The {title}'],
  winner_headline: ['{winner} Picked Up The Win'],
}

const NO_LOSER_EXCERPTS: TemplateMap = {
  andnew_excerpt: ['{winner} captured the {title} in a {match_type}.'],
  andstill_excerpt: ['{winner} retained the {title} in a {match_type}.'],
  winner_excerpt: ['{winner} got the victory in a {match_type}.'],
}

function templatesFor(category: string, hasLoser: boolean, custom: TemplateMap, fallback: TemplateMap, noLoser: TemplateMap): string[] {
  const pool = custom[category]?.length ? custom[category] : fallback[category]
  const usable = hasLoser ? pool : pool.filter((t) => !t.includes('{loser}'))
  return usable.length ? usable : noLoser[category]
}

export function buildHeadline(match: any, andNewIds: Set<string>, tplMap: TemplateMap, reignStarts?: Set<string>, showDate?: string, turn = 0): string {
  const effectiveType = match.scheme === 'Promo' ? 'Promo' : match.match_type
  const promoLabel = match.scheme === 'Promo' && match.stipulation ? match.stipulation : effectiveType
  const winner = (match.match_participants ?? []).find((p: any) => p.result === 'winner')
  const promoSubject = match.scheme === 'Promo'
    ? (winner ?? (match.match_participants ?? [])[0] ?? null) : null
  const drawn = sideNames(match.match_participants, 'draw')
  if (!winner) {
    if (drawn.length) return `${drawn.join(' & ')} Fought To A Draw${match.is_title_match && match.titles?.name ? ` For The ${match.titles.name}` : ''}`
    if (promoSubject) return `${participantName(promoSubject)} — ${promoLabel}`
    return promoLabel
  }
  const wName = winnerNames(match.match_participants)
  const losers = sideNames(match.match_participants, 'loser')
  const lName = losers.length <= 3 ? losers.join(' & ') : losers.slice(0, 2).join(', ') + ' & more'
  const hashtag = deriveHashtag(match, andNewIds, reignStarts, showDate)
  const titleName = match.titles?.name ?? 'Title'
  const tokens = { winner: wName, loser: lName, title: titleName, match_type: promoLabel }

  const catKey = `${categoryOf(hashtag)}_headline`
  const pool = templatesFor(catKey, losers.length > 0, tplMap, FALLBACK_HEADLINES, NO_LOSER_HEADLINES)
  return fillTemplate(pick(pool, `${showDate}|${catKey}`, turn), tokens)
}

export function buildExcerpt(match: any, andNewIds: Set<string>, tplMap: TemplateMap, reignStarts?: Set<string>, showDate?: string, turn = 0): string {
  const losers = sideNames(match.match_participants, 'loser')
  const wName = winnerNames(match.match_participants)
  const hashtag = deriveHashtag(match, andNewIds, reignStarts, showDate)
  const titleName = match.titles?.name ?? 'title'
  const effectiveType = match.scheme === 'Promo' ? 'Promo' : match.match_type
  const stip = match.stipulation ? ` ${match.stipulation}` : ''
  const tokens = { winner: wName, loser: losers.join(' and '), title: titleName, match_type: `${effectiveType}${stip}` }
  const drawn = sideNames(match.match_participants, 'draw')
  if (!wName && drawn.length) return `${drawn.join(' and ')} went to a draw in a ${tokens.match_type}.`

  const catKey = `${categoryOf(hashtag)}_excerpt`
  const pool = templatesFor(catKey, losers.length > 0, tplMap, FALLBACK_EXCERPTS, NO_LOSER_EXCERPTS)
  return fillTemplate(pick(pool, `${showDate}|${catKey}`, turn), tokens)
}
