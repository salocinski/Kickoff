import type { Data } from './profiles'

/** Équipe enregistrée : joueurs fixes (ids de profils, 2 ou 3 au total), non modifiable après sa création. */
export interface Team {
  id: string
  name: string
  memberIds: string[]
}

export const TEAM_MIN = 2
export const TEAM_MAX = 3
const MAX_NAME = 64

/** Équipes lues du fichier : seules les entrées valides sont gardées (id et nom texte, 2 à 3 ids distincts, nom unique). */
export function cleanTeams(raw: unknown): Team[] {
  const out: Team[] = []
  for (const t of Array.isArray(raw) ? raw : []) {
    const name = typeof t?.name === 'string' ? t.name.trim().slice(0, MAX_NAME) : ''
    const ids: string[] = Array.isArray(t?.memberIds) ? [...new Set<string>(t.memberIds.filter((x: unknown): x is string => typeof x === 'string'))] : []
    if (typeof t?.id !== 'string' || !name || ids.length < TEAM_MIN || ids.length > TEAM_MAX) continue
    if (out.some((x) => x.id === t.id || x.name.toLowerCase() === name.toLowerCase())) continue
    out.push({ id: t.id, name, memberIds: ids })
  }
  return out
}

/** Crée une équipe ; null si le nom est vide ou déjà pris (insensible à la casse), si le nombre de joueurs n'est pas 2 ou 3, ou si un profil est inconnu. */
export function createTeam(d: Data, name: string, memberIds: string[], id: string): Data | null {
  const n = String(name ?? '').trim().slice(0, MAX_NAME)
  const ids = [...new Set(memberIds)]
  if (!n || ids.length < TEAM_MIN || ids.length > TEAM_MAX || !ids.every((m) => d.profiles.some((p) => p.id === m))) return null
  if ((d.teams ?? []).some((t) => t.name.toLowerCase() === n.toLowerCase())) return null
  return { ...d, teams: [...(d.teams ?? []), { id, name: n, memberIds: ids }] }
}

/** Supprime l'équipe ; ses sessions passées restent dans l'historique des profils. */
export function deleteTeam(d: Data, id: string): Data | null {
  if (!(d.teams ?? []).some((t) => t.id === id)) return null
  const teams = (d.teams ?? []).filter((t) => t.id !== id)
  const { teams: _old, ...rest } = d
  return teams.length ? { ...rest, teams } : rest
}

/** Utilisable pour démarrer : tous ses joueurs existent encore et le profil actif en fait partie. */
export const teamAvailable = (d: Data, t: Team, activeId: string): boolean =>
  t.memberIds.includes(activeId) && t.memberIds.every((m) => d.profiles.some((p) => p.id === m))

/** Groupe d'une session d'équipe : nom de l'équipe et pseudos des autres joueurs ; null si l'équipe est inconnue ou indisponible. */
export function teamGroup(d: Data, teamId: string, activeId: string): { name: string; mates: string[]; teamId: string } | null {
  const t = (d.teams ?? []).find((x) => x.id === teamId)
  if (!t || !teamAvailable(d, t, activeId)) return null
  const mates = t.memberIds.filter((m) => m !== activeId).map((m) => d.profiles.find((p) => p.id === m)!.name)
  return { name: t.name, mates, teamId: t.id }
}
