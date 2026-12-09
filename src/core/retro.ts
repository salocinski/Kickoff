import { mmrSummary, type MmrSummary } from './ranks'
import { records } from './records'
import { computeStatsByMode } from './stats'
import type { MatchRecord, Session } from './types'

export interface ModeRetro {
  playlist: number
  matches: number
  winRate: number
  shotAccuracy: number
  usualWinRate: number | null // moyenne des matchs précédents du même mode ; null s'il n'y en a pas
  usualAccuracy: number | null
}

export interface Retro {
  durationMs: number
  matches: number
  wins: number
  losses: number
  best: MatchRecord | null // meilleur match de la session (points)
  winStreak: number
  mmr: MmrSummary[]
  modes: ModeRetro[]
}

/** Bilan d'une session terminée, comparé aux matchs précédents (hors cette session) du même mode. */
export function retrospective(s: Session, past: MatchRecord[], now: number): Retro {
  const usual = new Map(computeStatsByMode(past).map((t) => [t.playlist, t.stats]))
  const wins = s.matches.filter((m) => m.won).length
  return {
    durationMs: Math.max(0, (s.endedAt ?? now) - s.startedAt),
    matches: s.matches.length,
    wins,
    losses: s.matches.length - wins,
    best: s.matches.reduce<MatchRecord | null>((b, m) => (!b || m.score > b.score ? m : b), null),
    winStreak: records(s.matches).winStreak,
    mmr: mmrSummary(s.mmr),
    modes: computeStatsByMode(s.matches).map((t) => ({
      playlist: t.playlist, matches: t.stats.matches, winRate: t.stats.winRate, shotAccuracy: t.stats.shotAccuracy,
      usualWinRate: usual.get(t.playlist)?.winRate ?? null, usualAccuracy: usual.get(t.playlist)?.shotAccuracy ?? null
    }))
  }
}
