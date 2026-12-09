import type { Session } from './types'
import type { Season } from './seasons'

export interface Profile {
  id: string
  name: string // pseudo en jeu
  sessions: Session[]
}

export interface Data {
  profiles: Profile[]
  activeProfileId: string // '' si aucun profil
  seasons: Season[] // communes à tous les profils
}

const MAX_NAME = 64
const clean = (n: unknown) => String(n ?? '').trim().slice(0, MAX_NAME)
const taken = (d: Data, name: string, exceptId = '') =>
  d.profiles.some((p) => p.id !== exceptId && p.name.toLowerCase() === name.toLowerCase())

/** Lit le fichier de données, y compris l'ancien format (un seul pseudo + sessions) qui devient le premier profil. */
export function migrate(raw: unknown, newId: () => string): Data {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const seasons = (Array.isArray(r.seasons) ? (r.seasons as Partial<Season>[]) : [])
    .filter((s) => typeof s?.id === 'string' && typeof s?.name === 'string' && Number.isFinite(s?.start))
    .map((s) => ({ id: s.id as string, name: s.name as string, start: s.start as number, ...(Number.isFinite(s.end) ? { end: s.end as number } : {}) }))
  if (Array.isArray(r.profiles)) {
    const profiles = (r.profiles as Partial<Profile>[])
      .filter((p) => typeof p?.id === 'string' && typeof p?.name === 'string')
      .map((p) => ({ id: p.id as string, name: p.name as string, sessions: Array.isArray(p.sessions) ? p.sessions : [] }))
    const active = profiles.some((p) => p.id === r.activeProfileId) ? (r.activeProfileId as string) : (profiles[0]?.id ?? '')
    return { profiles, activeProfileId: active, seasons }
  }
  const name = clean(r.playerName)
  const sessions = Array.isArray(r.sessions) ? (r.sessions as Session[]) : []
  if (!name && !sessions.length) return { profiles: [], activeProfileId: '', seasons }
  const id = newId()
  return { profiles: [{ id, name: name || 'Joueur', sessions }], activeProfileId: id, seasons }
}

/** Ajoute un profil et le rend actif ; null si le pseudo est vide ou déjà pris (insensible à la casse). */
export function addProfile(d: Data, name: string, id: string): Data | null {
  const n = clean(name)
  if (!n || taken(d, n)) return null
  return { ...d, profiles: [...d.profiles, { id, name: n, sessions: [] }], activeProfileId: id }
}

export function renameProfile(d: Data, id: string, name: string): Data | null {
  const n = clean(name)
  if (!n || taken(d, n, id) || !d.profiles.some((p) => p.id === id)) return null
  return { ...d, profiles: d.profiles.map((p) => (p.id === id ? { ...p, name: n } : p)) }
}

export function selectProfile(d: Data, id: string): Data | null {
  return d.profiles.some((p) => p.id === id) ? { ...d, activeProfileId: id } : null
}

/** Supprime le profil et ses sessions ; le premier profil restant devient actif si besoin. */
export function removeProfile(d: Data, id: string): Data | null {
  if (!d.profiles.some((p) => p.id === id)) return null
  const profiles = d.profiles.filter((p) => p.id !== id)
  return { ...d, profiles, activeProfileId: d.activeProfileId === id ? (profiles[0]?.id ?? '') : d.activeProfileId }
}

/** Copie des données avec la session (remplacée si même id, sinon ajoutée) dans le profil. */
export function withSession(d: Data, profileId: string, s: Session): Data {
  return {
    ...d,
    profiles: d.profiles.map((p) =>
      p.id !== profileId ? p : { ...p, sessions: p.sessions.some((x) => x.id === s.id) ? p.sessions.map((x) => (x.id === s.id ? s : x)) : [...p.sessions, s] }
    )
  }
}
