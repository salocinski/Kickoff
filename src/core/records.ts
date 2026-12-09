import type { MatchRecord } from './types'

export type BestKey = 'goals' | 'assists' | 'shots' | 'saves' | 'score'
export const BEST_KEYS: BestKey[] = ['goals', 'assists', 'shots', 'saves', 'score']

export interface Best { value: number; at: number }

export interface Records {
  matches: number
  bests: Record<BestKey, Best | null>
  winStreak: number
  lossStreak: number
}

/** Meilleur match par statistique (le plus ancien en cas d'égalité) et plus longues séries de victoires / défaites, par ordre chronologique. */
export function records(ms: MatchRecord[]): Records {
  const sorted = [...ms].sort((a, b) => a.endedAt - b.endedAt)
  const bests = Object.fromEntries(BEST_KEYS.map((k) => [k, null])) as Record<BestKey, Best | null>
  let win = 0, loss = 0, w = 0, l = 0
  for (const m of sorted) {
    for (const k of BEST_KEYS) if (!bests[k] || m[k] > bests[k]!.value) bests[k] = { value: m[k], at: m.endedAt }
    w = m.won ? w + 1 : 0
    l = m.won ? 0 : l + 1
    win = Math.max(win, w)
    loss = Math.max(loss, l)
  }
  return { matches: sorted.length, bests, winStreak: win, lossStreak: loss }
}
