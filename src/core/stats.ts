import type { MatchRecord, Stats } from './types'

export type Period = 'session' | 'day' | 'week' | 'total'

/** Début de période en heure locale : minuit pour « jour », lundi minuit pour « semaine », 0 pour « total ». */
export function periodStart(p: Exclude<Period, 'session'>, now: number): number {
  if (p === 'total') return 0
  const d = new Date(now)
  d.setHours(0, 0, 0, 0)
  if (p === 'week') d.setDate(d.getDate() - ((d.getDay() + 6) % 7)) // lundi = 0
  return d.getTime()
}

export const inPeriod = (matches: MatchRecord[], p: Exclude<Period, 'session'>, now: number): MatchRecord[] =>
  matches.filter((m) => m.endedAt >= periodStart(p, now))

export interface ModeStats {
  playlist: number
  stats: Stats
}

/** Stats par mode de jeu, les modes les plus joués d'abord. */
export function computeStatsByMode(matches: MatchRecord[]): ModeStats[] {
  const groups = new Map<number, MatchRecord[]>()
  for (const m of matches) groups.set(m.playlist ?? 0, [...(groups.get(m.playlist ?? 0) ?? []), m])
  return [...groups]
    .map(([playlist, ms]) => ({ playlist, stats: computeStats(ms) }))
    .sort((a, b) => b.stats.matches - a.stats.matches)
}

export function computeStats(matches: MatchRecord[]): Stats {
  const n = matches.length
  const wins = matches.filter((m) => m.won).length
  const goals = matches.reduce((s, m) => s + m.goals, 0)
  const shots = matches.reduce((s, m) => s + m.shots, 0)
  const avg = (f: (m: MatchRecord) => number) => (n ? matches.reduce((s, m) => s + f(m), 0) / n : 0)
  return {
    matches: n,
    wins,
    losses: n - wins,
    winRate: n ? wins / n : 0,
    avgGoals: avg((m) => m.goals),
    avgAssists: avg((m) => m.assists),
    avgShots: avg((m) => m.shots),
    avgSaves: avg((m) => m.saves),
    shotAccuracy: shots ? goals / shots : 0,
    avgScore: avg((m) => m.score)
  }
}