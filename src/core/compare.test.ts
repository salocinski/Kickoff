import { describe, expect, it } from 'vitest'
import { compareRows, currentAndPrevious } from './compare'
import { computeStats } from './stats'
import type { MatchRecord } from './types'

const at = (mo: number, d: number, h = 12) => new Date(2026, mo - 1, d, h).getTime()
const m = (o: Partial<MatchRecord>): MatchRecord => ({ id: 'x', endedAt: 0, won: true, score: 0, goals: 0, assists: 0, shots: 0, saves: 0, playlist: 11, ...o })

describe('currentAndPrevious', () => {
  const now = at(12, 9, 15) // mercredi 9 décembre 2026
  const ms = [m({ id: 'a', endedAt: at(12, 9, 9) }), m({ id: 'b', endedAt: at(12, 8, 22) }), m({ id: 'c', endedAt: at(12, 7, 0) }), m({ id: 'd', endedAt: at(12, 6, 23) }), m({ id: 'e', endedAt: at(11, 20) })]
  it('jour : aujourd\'hui contre hier', () => {
    const r = currentAndPrevious(ms, 'day', now)
    expect(r.current.map((x) => x.id)).toEqual(['a'])
    expect(r.previous.map((x) => x.id)).toEqual(['b'])
  })
  it('semaine : depuis lundi minuit (inclus) contre la semaine précédente (lundi → dimanche)', () => {
    const r = currentAndPrevious(ms, 'week', now)
    expect(r.current.map((x) => x.id)).toEqual(['a', 'b', 'c'])
    expect(r.previous.map((x) => x.id)).toEqual(['d'])
  })
})

describe('compareRows', () => {
  it('écart A − B sur chaque ligne, victoires et précision en proportion', () => {
    const a = computeStats([m({ won: true, goals: 2, shots: 4 }), m({ won: true, goals: 2, shots: 4 })])
    const b = computeStats([m({ won: true, goals: 1, shots: 4 }), m({ won: false, goals: 0, shots: 4 })])
    const rows = compareRows(a, b)
    expect(rows.find((r) => r.label === 'Victoires')).toMatchObject({ pct: true, delta: 0.5 })
    expect(rows.find((r) => r.label === 'Buts / match')!.delta).toBeCloseTo(1.5)
    expect(rows.find((r) => r.label === 'Précision de tir')!.delta).toBeCloseTo(0.5 - 1 / 8)
    expect(rows).toHaveLength(7)
  })
})
