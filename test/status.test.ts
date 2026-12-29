import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { FlatGame } from '../src/filters'
import { scoreTag, shouldShowScore } from '../src/score'
import { filterByFocus, matchPhase } from '../src/time'
import { statusLabel } from '../src/types'

const now = new Date(2026, 9, 10, 20, 0)
const game = (status: number, date: string, home = 0, away = 0) =>
  ({ status, date, score: { home, away } }) as FlatGame

test('status 4 is a finished match with a result', () => {
  const g = game(4, '2026-10-10T15:00:00', 5, 6)
  assert.equal(matchPhase(g, now), 'done')
  assert.equal(statusLabel(4), 'Slut')
  assert.equal(scoreTag('done', 4), 'FT')
  assert.deepEqual(filterByFocus([g], 'results', now), [g])
})

test('a finished 0–0 shows its score, a missing score (-1) does not', () => {
  assert.equal(shouldShowScore(game(4, '2026-10-10T15:00:00')), true)
  assert.equal(shouldShowScore(game(4, '2026-10-10T15:00:00', -1, -1)), false)
})

test('status 3 is only live around kickoff and never a result later', () => {
  assert.equal(matchPhase(game(3, '2026-10-10T19:00:00'), now), 'live')
  const old = game(3, '2026-04-05T17:00:00')
  assert.equal(matchPhase(old, now), 'done')
  assert.deepEqual(filterByFocus([old], 'results', now), [])
  assert.equal(scoreTag('done', 3), null)
})
