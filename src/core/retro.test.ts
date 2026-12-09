import { describe, expect, it } from 'vitest'
import { retrospective } from './retro'
import type { MatchRecord, Session } from './types'

const m = (o: Partial<MatchRecord>): MatchRecord => ({ id: 'x', endedAt: 0, won: true, score: 0, goals: 0, assists: 0, shots: 0, saves: 0, playlist: 11, ...o })
const sess = (matches: MatchRecord[], o: Partial<Session> = {}): Session => ({ id: 's', startedAt: 1000, matches, ...o })

describe('retrospective', () => {
  it('durée, V/D, meilleur match, série et variation de MMR', () => {
    const r = retrospective(
      sess([m({ id: 'a', endedAt: 1, score: 300 }), m({ id: 'b', endedAt: 2, score: 520 }), m({ id: 'c', endedAt: 3, won: false })], { endedAt: 61000, mmr: [{ at: 1, mode: '2v2', mmr: 1000 }, { at: 2, mode: '2v2', mmr: 1030 }] }),
      [], 0
    )
    expect(r).toMatchObject({ durationMs: 60000, matches: 3, wins: 2, losses: 1, winStreak: 2 })
    expect(r.best!.id).toBe('b')
    expect(r.mmr).toEqual([{ mode: '2v2', first: 1000, last: 1030, delta: 30, count: 2 }])
  })
  it('compare chaque mode à la moyenne des matchs précédents ; null sans historique', () => {
    const past = [m({ won: false, goals: 0, shots: 4 }), m({ won: true, goals: 1, shots: 4 })]
    const r = retrospective(sess([m({ won: true, goals: 2, shots: 4 }), m({ playlist: 10 })]), past, 5000)
    const d = r.modes.find((x) => x.playlist === 11)!
    expect(d.usualWinRate).toBe(0.5)
    expect(d.usualAccuracy).toBeCloseTo(1 / 8)
    expect(d.shotAccuracy).toBeCloseTo(0.5)
    expect(r.modes.find((x) => x.playlist === 10)!.usualWinRate).toBeNull()
    expect(r.durationMs).toBe(4000) // pas de fin : maintenant − début
  })
})
