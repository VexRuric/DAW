import test from 'node:test'
import assert from 'node:assert/strict'
import { layoutFor, firstName, initialsOf } from '../lib/booked-card.ts'

test('singles and 2v2 tag use full portraits, left against right', () => {
  assert.deepEqual(layoutFor([1, 1]), { mode: 'versus', tier: 'full' })
  assert.deepEqual(layoutFor([2, 2]), { mode: 'versus', tier: 'full' })
  assert.deepEqual(layoutFor([2, 1]), { mode: 'versus', tier: 'full' }) // handicap
})

test('3v3 and 4v4 tag go compact, then mini past four a side', () => {
  assert.equal(layoutFor([3, 3]).tier, 'compact')
  assert.equal(layoutFor([4, 4]).tier, 'compact')
  assert.equal(layoutFor([5, 5]).tier, 'mini')
  assert.equal(layoutFor([8, 8]).tier, 'mini')
  assert.equal(layoutFor([9, 3]).tier, 'stack')
})

test('three or more sides are a field, sized by the whole cast', () => {
  assert.deepEqual(layoutFor([1, 1, 1]), { mode: 'field', tier: 'full' })
  assert.deepEqual(layoutFor([1, 1, 1, 1]), { mode: 'field', tier: 'full' })
  assert.equal(layoutFor([1, 1, 1, 1, 1, 1]).tier, 'compact')
  assert.equal(layoutFor(Array(8).fill(1)).tier, 'compact')
  assert.equal(layoutFor(Array(9).fill(1)).tier, 'stack')
  assert.equal(layoutFor(Array(30).fill(1)).tier, 'stack')
})

test('2v2v2 and 2v2v2v2 keep each team together with VS between', () => {
  assert.deepEqual(layoutFor([2, 2, 2]), { mode: 'sides', tier: 'compact' })
  assert.deepEqual(layoutFor([2, 2, 2, 2]), { mode: 'sides', tier: 'compact' })
  assert.equal(layoutFor([3, 3, 3]).tier, 'mini')
})

test('empty sides are ignored and an empty match does not crash', () => {
  assert.deepEqual(layoutFor([1, 0, 1]), { mode: 'versus', tier: 'full' })
  assert.deepEqual(layoutFor([]), { mode: 'field', tier: 'full' })
})

test('first names and initials', () => {
  assert.equal(firstName('  Rick   Flair '), 'Rick')
  assert.equal(firstName('Supercalifragilistic Name'), 'Supercalifr…')
  assert.equal(firstName(''), '')
  assert.equal(initialsOf('Rick Flair'), 'RF')
  assert.equal(initialsOf('Sting'), 'ST')
  assert.equal(initialsOf('  '), '?')
})
