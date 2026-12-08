import type { MatchRecord, Stats } from './types'

export function computeStats(matches: MatchRecord[]): Stats {
  const n = matches.length
  const wins = matches.filter((m) => m.won).length
  const avg = (f: (m: MatchRecord) => number) => (n ? matches.reduce((s, m) => s + f(m), 0) / n : 0)
  return {
    matches: n,
    wins,
    losses: n - wins,
    winRate: n ? wins / n : 0,
    avgGoals: avg((m) => m.goals),
    avgAssists: avg((m) => m.assists),
    avgShots: avg((m) => m.shots),
    avgScore: avg((m) => m.score)
  }
}
