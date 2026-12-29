import type { FlatGame } from './filters'
import { matchPhase, type MatchPhase } from './time'
import { isFinishedStatus } from './types'

/**
 * Only trust final scores from matches-today.
 * Live feeds often stay at 0–0 while the real score moves — don't show those digits.
 */
export function shouldShowScore(game: Pick<FlatGame, 'status' | 'score' | 'date'>, _now = new Date()) {
  // -1 means "no result reported".
  if (game.score.home < 0 || game.score.away < 0) return false
  if (isFinishedStatus(game.status)) return true
  if (game.status === 0) {
    return game.score.home !== 0 || game.score.away !== 0
  }
  return false
}

export function scoreTone(phase: MatchPhase, status: number): 'live' | 'ht' | 'ft' | 'pending' | 'other' {
  if (phase === 'live') return status === 3 ? 'ht' : 'live'
  if (isFinishedStatus(status)) return 'ft'
  if (phase === 'later' || phase === 'soon' || status === 5) return 'pending'
  return 'other'
}

export function scoreTag(phase: MatchPhase, status: number): string | null {
  if (phase === 'live') return status === 3 ? 'HT' : 'LIVE'
  if (isFinishedStatus(status)) return 'FT'
  if (status === 0) return 'INSTÄLLD'
  return null
}

export function isInPlay(game: Pick<FlatGame, 'status' | 'date'>, now = new Date()) {
  return matchPhase(game, now) === 'live'
}
