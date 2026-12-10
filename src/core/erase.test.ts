import { describe, expect, it } from 'vitest'
import { clearAll, clearHistory, dataSummary, ensureMain, type Data } from './profiles'
import type { MatchRecord, Session } from './types'

const match = (id: string) => ({ id } as unknown as MatchRecord)
const session = (id: string, n: number): Session => ({ id, startedAt: 1, matches: Array.from({ length: n }, (_, i) => match(id + i)) })
const d: Data = {
  profiles: [
    { id: 'a', name: 'Alpha', sessions: [session('s1', 2), session('s2', 1)], archive: { x: [] }, teamArchive: {} },
    { id: 'b', name: 'Beta', sessions: [session('s3', 4)], hidden: true }
  ],
  activeProfileId: 'a', seasons: [{ id: 'x', name: 'Saison', start: 1 }], teams: [{ id: 't', name: 'Duo', memberIds: ['a', 'b'] }], mainProfileId: 'a', settings: { autoHud: true }
}

describe('dataSummary', () => {
  it('compte ce qu\'un effacement supprimerait', () => {
    expect(dataSummary(d)).toEqual({ profiles: 2, sessions: 3, matches: 7, archives: 1, seasons: 1, teams: 1 })
    expect(dataSummary(clearAll())).toEqual({ profiles: 0, sessions: 0, matches: 0, archives: 0, seasons: 0, teams: 0 })
  })
})

describe('clearHistory', () => {
  it('vide sessions et moyennes de saisons, garde profils, saisons, équipes, principal et réglages', () => {
    const c = clearHistory(d)
    expect(c.profiles).toEqual([{ id: 'a', name: 'Alpha', sessions: [] }, { id: 'b', name: 'Beta', sessions: [], hidden: true }])
    expect(c.seasons).toEqual(d.seasons)
    expect(c.teams).toEqual(d.teams)
    expect(c.mainProfileId).toBe('a')
    expect(c.settings).toEqual({ autoHud: true })
    expect(c.activeProfileId).toBe('a')
  })
})

describe('clearAll', () => {
  it('repart de zéro et reste cohérent', () => {
    expect(clearAll()).toEqual({ profiles: [], activeProfileId: '', seasons: [] })
    expect(ensureMain(clearAll())).toEqual(clearAll())
  })
})
