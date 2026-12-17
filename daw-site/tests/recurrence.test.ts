import test from 'node:test'
import assert from 'node:assert/strict'
import { occurrences, seriesShowName, addDays, weekdayOf, MAX_OCCURRENCES } from '../lib/show-recurrence.ts'

test('weekday maths: 2026-12-18 is a Friday', () => {
  assert.equal(weekdayOf('2026-12-18'), 5)
  assert.equal(addDays('2026-12-30', 3), '2027-01-02')
})

test('weekly on one day', () => {
  const r = occurrences({ start: '2026-12-18', unit: 'week', every: 1, weekdays: [5], until: '2027-01-08' })
  assert.deepEqual(r, ['2026-12-18', '2026-12-25', '2027-01-01', '2027-01-08'])
})

test('weekly on several days, in date order', () => {
  const r = occurrences({ start: '2026-12-14', unit: 'week', every: 1, weekdays: [1, 3, 5], until: '2026-12-20' })
  assert.deepEqual(r, ['2026-12-14', '2026-12-16', '2026-12-18'])
})

test('every 2 weeks counts from the week the series starts in', () => {
  const r = occurrences({ start: '2026-12-18', unit: 'week', every: 2, weekdays: [5], until: '2027-01-15' })
  assert.deepEqual(r, ['2026-12-18', '2027-01-01', '2027-01-15'])
})

test('weekly never includes days before the start date', () => {
  // Start on a Friday but also ask for Monday: that week\'s Monday is already past
  const r = occurrences({ start: '2026-12-18', unit: 'week', every: 1, weekdays: [1, 5], until: '2026-12-29' })
  assert.deepEqual(r, ['2026-12-18', '2026-12-21', '2026-12-25', '2026-12-28'])
})

test('daily with a step', () => {
  assert.deepEqual(occurrences({ start: '2026-12-30', unit: 'day', every: 2, weekdays: [], until: '2027-01-04' }),
    ['2026-12-30', '2027-01-01', '2027-01-03'])
})

test('monthly keeps the day, and shortens it in short months', () => {
  const r = occurrences({ start: '2026-01-31', unit: 'month', every: 1, weekdays: [], until: '2026-05-31' })
  assert.deepEqual(r, ['2026-01-31', '2026-02-28', '2026-03-31', '2026-04-30', '2026-05-31'])
})

test('monthly rolls over the year and honours the step', () => {
  const r = occurrences({ start: '2026-11-15', unit: 'month', every: 2, weekdays: [], until: '2027-07-15' })
  assert.deepEqual(r, ['2026-11-15', '2027-01-15', '2027-03-15', '2027-05-15', '2027-07-15'])
})

test('end before start, no weekdays, or bad input give nothing', () => {
  assert.deepEqual(occurrences({ start: '2026-12-18', unit: 'day', every: 1, weekdays: [], until: '2026-12-01' }), [])
  assert.deepEqual(occurrences({ start: '2026-12-18', unit: 'week', every: 1, weekdays: [], until: '2027-01-30' }), [])
  assert.deepEqual(occurrences({ start: '', unit: 'day', every: 1, weekdays: [], until: '2027-01-30' }), [])
})

test('a zero or negative step is treated as 1, never an endless loop', () => {
  const r = occurrences({ start: '2026-12-18', unit: 'day', every: 0, weekdays: [], until: '2026-12-20' })
  assert.deepEqual(r, ['2026-12-18', '2026-12-19', '2026-12-20'])
})

test('one batch is capped', () => {
  const r = occurrences({ start: '2026-01-01', unit: 'day', every: 1, weekdays: [], until: '2036-01-01' })
  assert.equal(r.length, MAX_OCCURRENCES)
})

test('series names follow the existing "Name — Mon D" convention', () => {
  assert.equal(seriesShowName(' DAW Warehouse LIVE ', '2026-12-18'), 'DAW Warehouse LIVE — Dec 18')
})
