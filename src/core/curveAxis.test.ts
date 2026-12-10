import { describe, expect, it } from 'vitest'
import { dayAxis } from './curveAxis'

const T = (mo: number, d: number, h = 20, mi = 0) => new Date(2026, mo - 1, d, h, mi).getTime() // heure locale, indépendant du fuseau

describe('dayAxis', () => {
  it('une colonne de largeur égale par jour joué, avec le nombre de jours depuis la précédente', () => {
    const a = dayAxis([T(11, 10), T(11, 10, 22), T(11, 12), T(11, 28)], 200, 800)
    expect(a.columns.map((c) => c.label)).toEqual(['10/11', '12/11', '28/11'])
    expect(a.columns.map((c) => c.gap)).toEqual([0, 2, 16])
    expect(a.columns.map((c) => c.x1 - c.x0)).toEqual([200, 200, 200])
    expect(a.columns[0].x0).toBe(200)
    expect(a.columns[2].x1).toBe(800)
  })

  it('une saisie seule est au centre de sa colonne', () => {
    expect(dayAxis([T(11, 10)], 200, 880).xs).toEqual([540])
  })

  it('les saisies d\'un même soir gardent l\'ordre de l\'heure et restent dans leur colonne', () => {
    const a = dayAxis([T(11, 10, 20, 10), T(11, 10, 21, 40), T(11, 10, 22, 55), T(11, 12, 21, 5)], 200, 880)
    const [x1, x2, x3, x4] = a.xs
    expect(x1).toBeLessThan(x2)
    expect(x2).toBeLessThan(x3)
    expect(x3).toBeLessThan(a.columns[0].x1)
    expect(x1).toBeGreaterThan(a.columns[0].x0)
    expect(x4).toBe(540 + 170) // seule de sa colonne : au centre
  })

  it('deux saisies presque simultanées ne sont pas étirées sur la colonne', () => {
    const a = dayAxis([T(11, 10, 20, 0), T(11, 10, 20, 1), T(11, 12)], 200, 880)
    expect(a.xs[1] - a.xs[0]).toBeGreaterThanOrEqual(0)
    expect(a.xs[1] - a.xs[0]).toBeLessThan(2) // 1 min sur 3 h minimum ≈ 1,4 px, et non les 238 px d'une colonne étirée
  })

  it('classe par jour même si les instants arrivent dans le désordre', () => {
    const a = dayAxis([T(11, 12), T(11, 10, 22), T(11, 10, 20)], 200, 880)
    expect(a.columns.map((c) => c.label)).toEqual(['10/11', '12/11'])
    expect(a.xs[2]).toBeLessThan(a.xs[1]) // 20 h avant 22 h
    expect(a.xs[1]).toBeLessThan(a.xs[0]) // le 10/11 avant le 12/11
  })

  it('peu de jours : toutes les dates et les écarts ; beaucoup : une date sur N, sans les écarts', () => {
    const peu = dayAxis([T(11, 10), T(11, 12), T(11, 28)], 200, 880)
    expect([peu.labelEvery, peu.showGaps]).toEqual([1, true])
    const beaucoup = dayAxis(Array.from({ length: 100 }, (_, i) => new Date(2026, 0, 1 + i, 20).getTime()), 200, 880)
    expect(beaucoup.showGaps).toBe(false)
    expect(beaucoup.labelEvery).toBeGreaterThan(1)
    expect(beaucoup.labelEvery).toBe(Math.ceil(46 / (680 / 100)))
  })

  it('aucune saisie : rien à placer', () => {
    expect(dayAxis([], 200, 880)).toEqual({ xs: [], columns: [], labelEvery: 1, showGaps: true })
  })
})
