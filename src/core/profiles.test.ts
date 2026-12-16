import { describe, expect, it } from 'vitest'
import { addProfile, migrate, removeProfile, renameProfile, selectProfile, setProfileMmr, withSession, type Data } from './profiles'
import type { Session } from './types'

const sess = (id: string): Session => ({ id, startedAt: 0, matches: [] })
let n = 0
const id = () => 'id' + ++n

describe('migrate', () => {
  it('ancien format : le pseudo et les sessions deviennent le premier profil actif', () => {
    const d = migrate({ playerName: 'Moi', sessions: [sess('s1')] }, () => 'p1')
    expect(d).toEqual({ profiles: [{ id: 'p1', name: 'Moi', sessions: [sess('s1')] }], activeProfileId: 'p1', seasons: [] })
  })
  it('vide ou invalide : aucun profil', () => {
    expect(migrate(null, id)).toEqual({ profiles: [], activeProfileId: '', seasons: [] })
    expect(migrate({ playerName: ' ', sessions: [] }, id)).toEqual({ profiles: [], activeProfileId: '', seasons: [] })
  })
  it('nouveau format : ignore les profils invalides, corrige le profil actif', () => {
    const d = migrate({ profiles: [{ id: 'a', name: 'A' }, { name: 'sans id' }], activeProfileId: 'zzz' }, id)
    expect(d).toEqual({ profiles: [{ id: 'a', name: 'A', sessions: [] }], activeProfileId: 'a', seasons: [] })
  })
})

describe('gestion des profils', () => {
  const base: Data = { profiles: [{ id: 'a', name: 'Alpha', sessions: [] }, { id: 'b', name: 'Beta', sessions: [sess('s')] }], activeProfileId: 'a', seasons: [] }

  it('ajout : actif, pseudo nettoyé ; refuse vide et doublon (casse ignorée)', () => {
    const d = addProfile(base, '  Gamma ', 'c')!
    expect(d.activeProfileId).toBe('c')
    expect(d.profiles[2].name).toBe('Gamma')
    expect(addProfile(base, '   ', 'x')).toBeNull()
    expect(addProfile(base, 'ALPHA', 'x')).toBeNull()
  })
  it('renommage : refuse le pseudo d’un autre, accepte le sien', () => {
    expect(renameProfile(base, 'a', 'beta')).toBeNull()
    expect(renameProfile(base, 'a', 'ALPHA')!.profiles[0].name).toBe('ALPHA')
    expect(renameProfile(base, 'zz', 'Nouveau')).toBeNull()
  })
  it('sélection : refuse un profil inconnu', () => {
    expect(selectProfile(base, 'b')!.activeProfileId).toBe('b')
    expect(selectProfile(base, 'zz')).toBeNull()
  })
  it('suppression : le profil actif supprimé laisse le premier restant actif', () => {
    const d = removeProfile(base, 'a')!
    expect(d.profiles.map((p) => p.id)).toEqual(['b'])
    expect(d.activeProfileId).toBe('b')
    expect(removeProfile(d, 'b')).toEqual({ profiles: [], activeProfileId: '', seasons: [] })
    expect(removeProfile(base, 'zz')).toBeNull()
  })
  it('withSession : ajoute puis remplace sans doublon, sans muter l’original', () => {
    const d1 = withSession(base, 'a', sess('x'))
    const d2 = withSession(d1, 'a', { ...sess('x'), endedAt: 5 })
    expect(d2.profiles[0].sessions).toEqual([{ ...sess('x'), endedAt: 5 }])
    expect(base.profiles[0].sessions).toEqual([])
  })
})

describe('MMR de départ du profil', () => {
  const d: Data = { profiles: [{ id: 'a', name: 'Alpha', sessions: [] }], activeProfileId: 'a', seasons: [] }
  it('enregistre une valeur par mode et remplace l’ancienne', () => {
    const d1 = setProfileMmr(d, 'a', '2v2', 900, 1)!
    const d2 = setProfileMmr(d1, 'a', '2v2', 950, 2)!
    const d3 = setProfileMmr(d2, 'a', '3v3', 700, 3)!
    expect(d3.profiles[0].mmr).toEqual([{ at: 2, mode: '2v2', mmr: 950 }, { at: 3, mode: '3v3', mmr: 700 }])
    expect(d.profiles[0].mmr).toBeUndefined()
  })
  it('refuse profil, mode ou valeur invalides', () => {
    expect(setProfileMmr(d, 'zz', '2v2', 900, 1)).toBeNull()
    expect(setProfileMmr(d, 'a', '4v4', 900, 1)).toBeNull()
    for (const v of [-1, 3001, 900.5, NaN, '900', null]) expect(setProfileMmr(d, 'a', '2v2', v, 1)).toBeNull()
  })
  it('relecture du fichier : valeurs valides gardées, la plus récente par mode', () => {
    const raw = { profiles: [{ id: 'a', name: 'Alpha', sessions: [], mmr: [{ at: 1, mode: '2v2', mmr: 800 }, { at: 5, mode: '2v2', mmr: 850 }, { at: 2, mode: 'x', mmr: 1 }, { at: 3, mode: '3v3', mmr: -4 }] }], activeProfileId: 'a' }
    expect(migrate(raw, id).profiles[0].mmr).toEqual([{ at: 5, mode: '2v2', mmr: 850 }])
  })
})
