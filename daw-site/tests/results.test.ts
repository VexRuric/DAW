import test from 'node:test'
import assert from 'node:assert/strict'
import { computeResults, initialWinner, bySide, openSide, groupSides, DRAW } from '../lib/results.ts'
import { insertParticipant } from '../lib/participants.ts'
import { isBlank, saveMatchResult } from '../lib/save-results.ts'
import { replaceMatches } from '../lib/replace-matches.ts'
import { fakeDb } from './fake-db.ts'

const w = (id: string) => ({ mp_id: id, wrestler_id: `w-${id}`, team_id: null })
const blank = { winner_mp_id: '', defeat_type: '', rating: '', notes: '', add_to_story_board: false, cash_in_title_id: '' }
const show = { id: 's1', name: 'Show', show_date: '2026-12-11' }

test('the whole winning side wins', () => {
  const r = computeResults([w('a'), w('b'), w('c'), w('d')], 'Tag Team', 'c', [])
  assert.deepEqual(r, { a: 'loser', b: 'loser', c: 'winner', d: 'winner' })
})

test('a run-in added after the card can win', () => {
  const r = computeResults([w('a'), w('b'), w('runin')], 'Singles', 'runin', [])
  assert.deepEqual(r, { a: 'loser', b: 'loser', runin: 'winner' })
})

test('picking a faction marks its members', () => {
  const faction = { mp_id: 'f', wrestler_id: null, team_id: 't1' }
  const r = computeResults([w('a'), w('b'), faction], 'Singles', 'f', [{ teamId: 't1', wrestlerId: 'w-b' }])
  assert.deepEqual(r, { a: 'loser', b: 'winner', f: 'winner' })
})

test('nothing picked is not a draw', () => {
  assert.deepEqual(computeResults([w('a'), w('b')], 'Singles', '', []), {})
  assert.equal(initialWinner([{ ...w('a'), result: 'loser' }], false), '')
  assert.equal(initialWinner([{ ...w('a'), result: 'draw' }], true), DRAW)
  assert.equal(isBlank(blank, []), true)
  assert.equal(isBlank(blank, [{ wrestler_id: 'x', team_id: null, amount: '5', reason: '' }]), false)
})

const match = { id: 'm1', match_number: 1, match_type: 'Singles', is_title_match: true, participants: [w('a'), w('b')] }
const fine = { wrestler_id: 'w-a', team_id: null, amount: '50', reason: 'chair' }

test('saving twice inserts a fine once', async () => {
  const db = fakeDb()
  const fines = [{ ...fine }]
  const args = { db: db.client, show, match, memberships: [], form: { ...blank, winner_mp_id: 'a' }, fines, syncTitle: async () => {}, onFineSaved: (i: number, id: string) => { fines[i] = { ...fines[i], id } as typeof fine } }
  await saveMatchResult(args)
  await saveMatchResult(args)
  assert.equal(db.writes('fines', 'insert').length, 1)
})

test('fines on a match with no winner are saved without touching results or titles', async () => {
  const db = fakeDb()
  let synced = false
  await saveMatchResult({ db: db.client, show, match, memberships: [], form: blank, fines: [{ ...fine }], syncTitle: async () => { synced = true }, onFineSaved: () => {} })
  assert.equal(db.writes('match_participants').length, 0)
  assert.equal(db.writes('fines', 'insert').length, 1)
  assert.equal('is_draw' in (db.writes('matches')[0].values as object), false)
  assert.equal(synced, false)
})

test('a failed write is thrown, not swallowed', async () => {
  const db = fakeDb({ fail: (table, op) => table === 'match_participants' && op === 'update' })
  await assert.rejects(saveMatchResult({ db: db.client, show, match, memberships: [], form: { ...blank, winner_mp_id: 'a' }, fines: [], syncTitle: async () => {}, onFineSaved: () => {} }))
})

const card = () => [{ id: 'old1', show_id: 's1', match_number: 1, is_draw: false, match_participants: [{ result: 'loser' }] }]

test('a failed matchcard save keeps the old card', async () => {
  const db = fakeDb({ matches: card() })
  await assert.rejects(replaceMatches(db.client, 's1', async () => {
    await db.client.from('matches').insert({ show_id: 's1', match_number: 1 })
    throw new Error('network')
  }), /network/)
  assert.deepEqual(db.rows('matches').map(m => [m.id, m.match_number]), [['old1', 1]])
})

test('a successful save replaces the card', async () => {
  const db = fakeDb({ matches: card() })
  await replaceMatches(db.client, 's1', async () => { await db.client.from('matches').insert({ show_id: 's1', match_number: 1 }) })
  assert.equal(db.rows('matches').length, 1)
  assert.notEqual(db.rows('matches')[0].id, 'old1')
})

test('a card with a recorded draw cannot be overwritten', async () => {
  const db = fakeDb({ matches: [{ ...card()[0], is_draw: true }] })
  await assert.rejects(replaceMatches(db.client, 's1', async () => {}), /already been entered/)
  assert.equal(db.writes('matches').length, 0)
})

test('stored sides hold even when the rows come back in another order', () => {
  const on = (id: string, side: number) => ({ ...w(id), side })
  const shuffled = [on('a', 1), on('c', 2), on('b', 1), on('d', 2)]
  assert.deepEqual(computeResults(shuffled, 'Tag Team', 'a', []), { a: 'winner', c: 'loser', b: 'winner', d: 'loser' })
  assert.deepEqual(bySide(shuffled).map(p => p.mp_id), ['a', 'b', 'c', 'd'])
})

test('a replacement joins the short side and a run-in joins none', () => {
  const on = (id: string, side: number) => ({ ...w(id), side })
  assert.equal(openSide([on('a', 1), on('c', 2), on('d', 2)], 'Tag Team'), 1)
  assert.equal(openSide([on('a', 1), on('b', 2)], 'Singles'), null)
  assert.deepEqual(computeResults([on('a', 1), on('b', 2), w('runin')], 'Singles', 'runin', []), { a: 'loser', b: 'loser', runin: 'winner' })
})

test('writes still work before the side column exists', async () => {
  const sent: Record<string, unknown>[] = []
  const db = { from: () => ({ insert: (row: Record<string, unknown>) => { sent.push(row); return { select: () => ({ single: async () => 'side' in row ? { data: null, error: { code: 'PGRST204' } } : { data: { id: 'x' }, error: null } }) } } }) }
  const res = await insertParticipant(db as never, { match_id: 'm', side: 2 })
  assert.equal(res.error, null)
  assert.deepEqual(sent, [{ match_id: 'm', side: 2 }, { match_id: 'm' }])
})

test('groupSides: two team rows with no stored sides are one side each', () => {
  const t = (id: string) => ({ mp_id: id, wrestler_id: null, team_id: `t-${id}` })
  assert.deepEqual(groupSides([t('a'), t('b')], 'Tag Team').map(s => s.length), [1, 1])
  // wrestlers still split two per side
  assert.deepEqual(groupSides([w('1'), w('2'), w('3'), w('4')], 'Tag Team').map(s => s.length), [2, 2])
})
