import { periodStart } from './stats'
import type { MatchRecord, Stats } from './types'

/** Période en cours et période précédente : jour (aujourd'hui / hier) ou semaine (depuis lundi / semaine précédente). */
export function currentAndPrevious(matches: MatchRecord[], span: 'day' | 'week', now: number): { current: MatchRecord[]; previous: MatchRecord[] } {
  const start = periodStart(span, now)
  const prevStart = periodStart(span, start - 1) // 1 ms avant le début courant = dans la période précédente
  return {
    current: matches.filter((m) => m.endedAt >= start),
    previous: matches.filter((m) => m.endedAt >= prevStart && m.endedAt < start)
  }
}

export interface CompareRow { label: string; a: number; b: number; pct: boolean; delta: number }

/** Lignes de comparaison A contre B (écart = A − B ; plus haut = mieux pour toutes les lignes). */
export function compareRows(a: Stats, b: Stats): CompareRow[] {
  const row = (label: string, k: keyof Stats, pct = false): CompareRow => ({ label, a: a[k], b: b[k], pct, delta: a[k] - b[k] })
  return [
    row('Victoires', 'winRate', true), row('Buts / match', 'avgGoals'), row('Passes / match', 'avgAssists'), row('Tirs / match', 'avgShots'),
    row('Précision de tir', 'shotAccuracy', true), row('Arrêts / match', 'avgSaves'), row('Points / match', 'avgScore')
  ]
}
