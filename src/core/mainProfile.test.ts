import { describe, expect, it } from 'vitest'
import { ensureMain, migrate, removeProfile, setMainProfile, setProfileHidden, startOnMain, type Data } from './profiles'

const base: Data = { profiles: [{ id: 'a', name: 'Alpha', sessions: [] }, { id: 'b', name: 'Beta', sessions: [], hidden: true }, { id: 'c', name: 'Gamma', sessions: [] }], activeProfileId: 'c', seasons: [] }

describe('setMainProfile', () => {
  it('désigne le principal et le rend visible ; profil inconnu refusé', () => {
    const d = setMainProfile(base, 'b')!
    expect(d.mainProfileId).toBe('b')
    expect(d.profiles.find((p) => p.id === 'b')).not.toHaveProperty('hidden')
    expect(setMainProfile(base, 'zzz')).toBeNull()
  })
})

describe('setProfileHidden', () => {
  const withMain = { ...base, mainProfileId: 'a' }
  it('masque et réaffiche un profil', () => {
    expect(setProfileHidden(withMain, 'c', true)!.profiles.find((p) => p.id === 'c')?.hidden).toBe(true)
    expect(setProfileHidden(withMain, 'b', false)!.profiles.find((p) => p.id === 'b')).not.toHaveProperty('hidden')
  })
  it('refuse de masquer le principal ou un profil inconnu', () => {
    expect(setProfileHidden(withMain, 'a', true)).toBeNull()
    expect(setProfileHidden(withMain, 'zzz', true)).toBeNull()
  })
})

describe('ensureMain / startOnMain', () => {
  it('sans principal valide, le profil actif le devient ; sans profil, le champ disparaît', () => {
    expect(ensureMain(base).mainProfileId).toBe('c')
    expect(ensureMain({ ...base, mainProfileId: 'zzz' }).mainProfileId).toBe('c')
    expect(ensureMain({ profiles: [], activeProfileId: '', seasons: [], mainProfileId: 'a' })).not.toHaveProperty('mainProfileId')
  })
  it('un principal masqué est réaffiché ; des données déjà valides ne sont pas recopiées', () => {
    expect(ensureMain({ ...base, mainProfileId: 'b' }).profiles.find((p) => p.id === 'b')).not.toHaveProperty('hidden')
    const ok = ensureMain(base)
    expect(ensureMain(ok)).toBe(ok)
  })
  it('au lancement, le profil actif devient le principal', () => {
    expect(startOnMain({ ...base, mainProfileId: 'a' }).activeProfileId).toBe('a')
    expect(startOnMain(base).activeProfileId).toBe('c') // pas de principal : l'actif le devient
  })
})

describe('removeProfile et profil principal', () => {
  const d = { ...base, mainProfileId: 'a' }
  it("refuse de supprimer le principal s'il reste d'autres profils, l'autorise sinon", () => {
    expect(removeProfile(d, 'a')).toBeNull()
    expect(removeProfile(d, 'b')?.profiles.map((p) => p.id)).toEqual(['a', 'c'])
    expect(removeProfile({ profiles: [d.profiles[0]], activeProfileId: 'a', seasons: [], mainProfileId: 'a' }, 'a')?.profiles).toEqual([])
  })
})

describe('lecture du fichier', () => {
  it('conserve le principal valide, les profils masqués et le réglage du mini-HUD', () => {
    const raw = { profiles: [{ id: 'a', name: 'A' }, { id: 'b', name: 'B', hidden: true }], activeProfileId: 'a', mainProfileId: 'a', settings: { autoHud: true } }
    const m = migrate(raw, () => 'n')
    expect(m.mainProfileId).toBe('a')
    expect(m.profiles[1].hidden).toBe(true)
    expect(m.settings).toEqual({ autoHud: true })
  })
  it('conserve une densité du mini-HUD valide et ignore une valeur inconnue', () => {
    const base = { profiles: [{ id: 'a', name: 'A' }], activeProfileId: 'a' }
    expect(migrate({ ...base, settings: { hudDensity: 'aere' } }, () => 'n').settings).toEqual({ hudDensity: 'aere' })
    expect(migrate({ ...base, settings: { autoHud: true, hudDensity: 'geant' } }, () => 'n').settings).toEqual({ autoHud: true })
  })
  it("conserve l'emplacement du mini-HUD et ignore une position invalide", () => {
    const base = { profiles: [{ id: 'a', name: 'A' }], activeProfileId: 'a' }
    expect(migrate({ ...base, settings: { hudPos: { x: 10, y: 20 } } }, () => 'n').settings).toEqual({ hudPos: { x: 10, y: 20 } })
    expect(migrate({ ...base, settings: { hudPos: { x: 'a', y: 20 } } }, () => 'n')).not.toHaveProperty('settings')
  })
  it('conserve un style de mini-HUD valide et ignore une valeur inconnue', () => {
    const base = { profiles: [{ id: 'a', name: 'A' }], activeProfileId: 'a' }
    expect(migrate({ ...base, settings: { hudStyle: 'rail' } }, () => 'n').settings).toEqual({ hudStyle: 'rail' })
    expect(migrate({ ...base, settings: { hudStyle: 'cube' } }, () => 'n')).not.toHaveProperty('settings')
  })
  it("ignore un principal inconnu et n'ajoute rien quand les champs sont absents", () => {
    const m = migrate({ profiles: [{ id: 'a', name: 'A' }], activeProfileId: 'a', mainProfileId: 'zzz', settings: { autoHud: 'oui' } }, () => 'n')
    expect(m).not.toHaveProperty('mainProfileId')
    expect(m).not.toHaveProperty('settings')
    expect(m.profiles[0]).not.toHaveProperty('hidden')
  })
})
