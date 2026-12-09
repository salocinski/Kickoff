import { describe, expect, it } from 'vitest'
import { addSeason, currentSeason, inSeason, parseDay, removeSeason, seasonRange, type Season } from './seasons'
import { migrate } from './profiles'
import type { MatchRecord } from './types'

const d = (s: string) => parseDay(s) as number
const S: Season[] = [{ id: 'b', name: 'Saison 2', start: d('2026-06-01') }, { id: 'a', name: 'Saison 1', start: d('2026-03-01') }]
const match = (endedAt: number) => ({ endedAt }) as MatchRecord

describe('saisons', () => {
  it('parseDay : minuit local, refuse les dates impossibles ou mal formées', () => {
    expect(new Date(d('2026-03-01')).getHours()).toBe(0)
    expect(parseDay('2026-02-30')).toBeNull()
    expect(parseDay('01/03/2026')).toBeNull()
    expect(parseDay('')).toBeNull()
  })
  it('addSeason : trie par début, refuse nom vide / doublon (casse) / date déjà prise / date invalide', () => {
    const r = addSeason([], ' Saison 1 ', d('2026-03-01'), 'a')
    expect(r).toEqual([{ id: 'a', name: 'Saison 1', start: d('2026-03-01') }])
    expect(addSeason(S, 'saison 1', d('2026-09-01'), 'x')).toBeNull()
    expect(addSeason(S, 'Autre', d('2026-03-01'), 'x')).toBeNull()
    expect(addSeason(S, '   ', d('2026-09-01'), 'x')).toBeNull()
    expect(addSeason(S, 'Autre', NaN, 'x')).toBeNull()
    expect(addSeason(S, 'Saison 3', d('2026-09-01'), 'c')?.map((s) => s.id)).toEqual(['a', 'b', 'c'])
  })
  it('removeSeason : retire, null si inconnue', () => {
    expect(removeSeason(S, 'a')?.map((s) => s.id)).toEqual(['b'])
    expect(removeSeason(S, 'zz')).toBeNull()
  })
  it('seasonRange : la fin est le début de la suivante ; la dernière est ouverte', () => {
    expect(seasonRange(S, 'a')).toEqual([d('2026-03-01'), d('2026-06-01')])
    expect(seasonRange(S, 'b')).toEqual([d('2026-06-01'), Infinity])
    expect(seasonRange(S, 'zz')).toBeNull()
  })
  it('inSeason : début inclus, fin exclue (le match de minuit pile va à la saison suivante)', () => {
    const ms = [match(d('2026-02-28')), match(d('2026-03-01')), match(d('2026-05-31') + 86399000), match(d('2026-06-01')), match(d('2027-01-01'))]
    expect(inSeason(ms, S, 'a').map((m) => m.endedAt)).toEqual([d('2026-03-01'), d('2026-05-31') + 86399000])
    expect(inSeason(ms, S, 'b').length).toBe(2)
    expect(inSeason(ms, S, 'zz')).toEqual([])
  })
  it('migration du fichier : saisons invalides ignorées, valides conservées', () => {
    const d = migrate({ profiles: [], seasons: [{ id: 's', name: 'S1', start: 5 }, { id: 'x' }, { id: 'y', name: 'Z', start: 'abc' }] }, () => 'i')
    expect(d.seasons).toEqual([{ id: 's', name: 'S1', start: 5 }])
  })
  it('currentSeason : dernière commencée, undefined avant la première', () => {
    expect(currentSeason(S, d('2026-07-01'))?.id).toBe('b')
    expect(currentSeason(S, d('2026-04-01'))?.id).toBe('a')
    expect(currentSeason(S, d('2026-01-01'))).toBeUndefined()
  })
})
