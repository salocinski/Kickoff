import { describe, expect, it } from 'vitest'
import { bestDay, byWeekday, MIN_MATCHES } from './weekday'
import type { MatchRecord } from './types'

const at = (d: number, h = 12) => new Date(2026, 11, d, h).getTime() // décembre 2026 : le 7 est un lundi
const m = (o: Partial<MatchRecord>): MatchRecord => ({ id: 'x', endedAt: 0, won: true, score: 0, goals: 0, assists: 0, shots: 0, saves: 0, playlist: 11, ...o })

describe('byWeekday', () => {
  it('range les matchs du lundi au dimanche (heure locale), dimanche en dernier', () => {
    const d = byWeekday([m({ endedAt: at(7) }), m({ endedAt: at(7, 23) }), m({ endedAt: at(13, 0) }), m({ endedAt: at(9), won: false })])
    expect(d.map((x) => x.stats.matches)).toEqual([2, 0, 1, 0, 0, 0, 1])
    expect(d[0].name).toBe('Lundi')
    expect(d[6].name).toBe('Dimanche')
    expect(d[2].stats.winRate).toBe(0)
  })
})

describe('bestDay', () => {
  const many = (day: number, wins: number, total: number) => Array.from({ length: total }, (_, i) => m({ endedAt: at(day), won: i < wins }))
  it('meilleur taux de victoires parmi les jours avec assez de matchs', () => {
    const d = byWeekday([...many(7, 5, 5), ...many(8, 4, 5), ...many(9, 2, MIN_MATCHES - 1)])
    expect(bestDay(d)!.name).toBe('Lundi')
  })
  it('un jour sous le seuil n\'est jamais retenu ; aucun jour éligible → null', () => {
    expect(bestDay(byWeekday(many(7, 4, MIN_MATCHES - 1)))).toBeNull()
  })
})
