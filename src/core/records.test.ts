import { describe, expect, it } from 'vitest'
import { records } from './records'
import type { MatchRecord } from './types'

const m = (o: Partial<MatchRecord>): MatchRecord => ({ id: 'x', endedAt: 0, won: true, score: 0, goals: 0, assists: 0, shots: 0, saves: 0, playlist: 11, ...o })

describe('records', () => {
  it('sans match : aucun record', () => {
    const r = records([])
    expect(r.matches).toBe(0)
    expect(r.bests.goals).toBeNull()
    expect(r.winStreak).toBe(0)
  })
  it('meilleur match par statistique, le plus ancien en cas d\'égalité', () => {
    const r = records([m({ endedAt: 3, goals: 4, saves: 2 }), m({ endedAt: 1, goals: 4, score: 500 }), m({ endedAt: 2, goals: 1, saves: 5 })])
    expect(r.bests.goals).toEqual({ value: 4, at: 1 })
    expect(r.bests.saves).toEqual({ value: 5, at: 2 })
    expect(r.bests.score).toEqual({ value: 500, at: 1 })
    expect(r.bests.assists).toEqual({ value: 0, at: 1 })
  })
  it('séries : ordre chronologique, quel que soit l\'ordre d\'entrée', () => {
    const r = records([m({ endedAt: 5, won: true }), m({ endedAt: 1, won: true }), m({ endedAt: 2, won: true }), m({ endedAt: 3, won: false }), m({ endedAt: 4, won: false }), m({ endedAt: 6, won: false })])
    expect(r.winStreak).toBe(2) // 1,2 puis 5 (coupée par 3,4)
    expect(r.lossStreak).toBe(2) // 3,4
  })
})
