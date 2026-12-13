import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildExcerpt, buildHeadline, rotationTurns } from '../lib/match-news.ts'

const solo = (name: string, result: string) => ({ result, wrestlers: { name }, teams: null })
const faction = (name: string, result: string) => ({ result, wrestlers: null, teams: { name } })
const match = (participants: object[], extra = {}) => ({ id: 'm1', match_type: 'Tag Team', is_title_match: false, match_participants: participants, ...extra })
const none = new Set<string>()
const text = (m: object) => `${buildHeadline(m, none, {})} | ${buildExcerpt(m, none, {})}`

test('a draw names both sides', () => {
  const t = text(match([solo('Ann', 'draw'), solo('Bo', 'draw')]))
  assert.equal(t, 'Ann & Bo Fought To A Draw | Ann and Bo went to a draw in a Tag Team.')
  const title = match([solo('Ann', 'draw'), solo('Bo', 'draw')], { is_title_match: true, titles: { id: 't', name: 'World Title' } })
  assert.match(buildHeadline(title, none, {}), /For The World Title$/)
})

test('a lone winner is never written as beating themselves', () => {
  for (let i = 0; i < 20; i++) {
    const m = match([solo('Ann', 'winner')], { id: 'm' + i })
    assert.equal(text(m), 'Ann Picked Up The Win | Ann got the victory in a Tag Team.')
    const custom = { winner_headline: ['{winner} Beat {loser}'] }
    assert.equal(buildHeadline(m, none, custom), 'Ann Picked Up The Win')
  }
})

test('a losing faction is named without also listing its members', () => {
  const m = match([solo('Ann', 'winner'), faction('The Nest', 'loser'), solo('Cy', 'loser'), solo('Di', 'loser')])
  assert.doesNotMatch(text(m), /Cy|Di\b/)
  assert.match(text(m), /The Nest/)
})

test('a show uses every headline before repeating one, and shows differ in order', () => {
  const card = Array.from({ length: 8 }, (_, i) => match([solo('Ann', 'winner'), solo('Bo', 'loser')], { id: 'm' + i }))
  const custom = { winner_headline: ['A {winner}', 'B {winner}', 'C {winner}', 'D {winner}'] }
  const turns = rotationTurns(card, none)
  const run = (date: string) => card.map((m) => buildHeadline(m, none, custom, undefined, date, turns.get(m.id))[0]).join('')
  const first = run('2026-12-11')
  assert.equal(new Set(first.slice(0, 4)).size, 4)
  assert.equal(first.slice(4), first.slice(0, 4))
  assert.equal(run('2026-12-11'), first)
  assert.ok(new Set(['2026-12-11', '2026-12-18', '2026-12-25', '2027-01-01'].map(run)).size > 1)
})
