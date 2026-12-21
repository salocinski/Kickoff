import { describe, expect, it } from 'vitest'
import { lastDelta, streak, tierProgress } from './hud'
import type { MatchRecord, MmrPoint } from './types'

const pt = (mmr: number, mode: MmrPoint['mode'] = '2v2'): MmrPoint => ({ at: 0, mode, mmr })
const m = (won: boolean) => ({ won }) as MatchRecord

describe('mini-HUD', () => {
  it('lastDelta : écart avec le point précédent du même mode', () => {
    expect(lastDelta([pt(1200), pt(1209)])).toBe(9)
    expect(lastDelta([pt(1200, '1v1'), pt(1300, '2v2'), pt(1190)])).toBe(-110)
    expect(lastDelta([pt(1200)])).toBeNull()
    expect(lastDelta([])).toBeNull()
  })
  it('streak : série en cours', () => {
    expect(streak([m(false), m(true), m(true), m(true)])).toEqual({ won: true, n: 3 })
    expect(streak([m(true), m(false)])).toEqual({ won: false, n: 1 })
    expect(streak([])).toBeNull()
  })
  it('tierProgress : entre 0 et 1, plein au sommet', () => {
    const p = tierProgress('2v2', 1247)
    expect(p).toBeGreaterThanOrEqual(0)
    expect(p).toBeLessThanOrEqual(1)
    expect(tierProgress('2v2', 99999)).toBe(1)
  })
})
