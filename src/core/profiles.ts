import type { MmrPoint, Session } from './types'
import { RANK_MODES } from './ranks'
import { seasonRange, type Season } from './seasons'
import { aggregateByMode, mergeModeAggs, type ModeAgg } from './stats'
import { addTeam, type TeamArchive } from './group'
import { cleanTeams, type Team } from './teams'

export interface Profile {
  id: string
  name: string // pseudo en jeu
  sessions: Session[]
  archive?: Record<string, ModeAgg[]> // id de saison clôturée → totaux par mode (le détail des matchs a été supprimé)
  teamArchive?: TeamArchive // idem pour les sessions de groupe, par équipe et par joueur
  hidden?: boolean // masqué de la barre latérale (sauf s'il est suivi) ; jamais vrai pour le profil principal
  mmr?: MmrPoint[] // MMR de départ saisi dans les Paramètres : au plus une valeur par mode, hors session (sert de base à la lecture auto et à la reprise)
}

/** Densité du mini-HUD : espacement interne et taille de la fenêtre. */
export const HUD_DENSITIES = ['compact', 'standard', 'aere'] as const
export type HudDensity = (typeof HUD_DENSITIES)[number]

/** Style du mini-HUD : la cartouche (défaut) ou l'un des designs sans fond de KIC-088. */
export const HUD_STYLES = ['carte', 'texte', 'ticker', 'anneau', 'barre', 'pastille', 'rail', 'evenement'] as const
export type HudStyle = (typeof HUD_STYLES)[number]

export interface Data {
  profiles: Profile[]
  activeProfileId: string // '' si aucun profil
  seasons: Season[] // communes à tous les profils
  teams?: Team[] // équipes enregistrées (joueurs fixes), communes à tous les profils ; absent = aucune
  mainProfileId?: string // profil principal : suivi à chaque lancement, toujours affiché ; absent = pas encore désigné (voir ensureMain)
  settings?: { autoHud?: boolean; hudDensity?: HudDensity; hudStyle?: HudStyle; hudPos?: { x: number; y: number } } // réglages de l'application (le démarrage avec Windows dépend du système, pas du fichier)
}

const NUM = ['matches', 'wins', 'goals', 'assists', 'shots', 'saves', 'score', 'playlist'] as const
/** Archive lue du fichier : seules les entrées entièrement numériques sont gardées ; undefined si rien de valide. */
function cleanArchive(raw: unknown): Record<string, ModeAgg[]> | undefined {
  if (!raw || typeof raw !== 'object') return undefined
  const out: Record<string, ModeAgg[]> = {}
  for (const [id, list] of Object.entries(raw)) {
    const ok = (Array.isArray(list) ? list : []).filter((a) => a && NUM.every((k) => Number.isFinite(a[k]))).map((a) => Object.fromEntries(NUM.map((k) => [k, a[k]])) as unknown as ModeAgg)
    if (ok.length) out[id] = ok
  }
  return Object.keys(out).length ? out : undefined
}

/** Registre d'équipes lu du fichier : seules les entrées valides sont gardées ; undefined si rien de valide. */
function cleanTeamArchive(raw: unknown): TeamArchive | undefined {
  if (!raw || typeof raw !== 'object') return undefined
  const out: TeamArchive = {}
  for (const [sid, teams] of Object.entries(raw)) {
    if (!teams || typeof teams !== 'object') continue
    for (const [team, members] of Object.entries(teams)) {
      const m = cleanArchive(members)
      if (m) out[sid] = { ...out[sid], [team]: m }
    }
  }
  return Object.keys(out).length ? out : undefined
}

/** MMR de profil lu du fichier : une valeur valide par mode au plus (la plus récente) ; undefined si rien de valide. */
function cleanMmr(raw: unknown): MmrPoint[] | undefined {
  const ok = (Array.isArray(raw) ? raw : []).filter((x) => x && RANK_MODES.includes(x.mode) && Number.isInteger(x.mmr) && x.mmr >= 0 && x.mmr <= 3000 && Number.isFinite(x.at))
  const out = RANK_MODES.flatMap((mode) => ok.filter((x) => x.mode === mode).sort((a, b) => b.at - a.at).slice(0, 1).map((x) => ({ at: x.at, mode, mmr: x.mmr })))
  return out.length ? out : undefined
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
      .map((p) => ({ id: p.id as string, name: p.name as string, sessions: Array.isArray(p.sessions) ? p.sessions : [], ...(p.hidden === true ? { hidden: true } : {}), ...(cleanArchive(p.archive) ? { archive: cleanArchive(p.archive) } : {}), ...(cleanTeamArchive(p.teamArchive) ? { teamArchive: cleanTeamArchive(p.teamArchive) } : {}), ...(cleanMmr(p.mmr) ? { mmr: cleanMmr(p.mmr) } : {}) }))
    const active = profiles.some((p) => p.id === r.activeProfileId) ? (r.activeProfileId as string) : (profiles[0]?.id ?? '')
    const teams = cleanTeams(r.teams)
    const main = profiles.some((p) => p.id === r.mainProfileId) ? { mainProfileId: r.mainProfileId as string } : {}
    const rs = r.settings as { autoHud?: unknown; hudDensity?: unknown; hudStyle?: unknown; hudPos?: { x?: unknown; y?: unknown } } | null
    const hudDensity = HUD_DENSITIES.find((d) => d === rs?.hudDensity) // valeur inconnue : défaut (standard)
    const hudStyle = HUD_STYLES.find((d) => d === rs?.hudStyle)
    const hudPos = Number.isInteger(rs?.hudPos?.x) && Number.isInteger(rs?.hudPos?.y) ? { x: rs?.hudPos?.x as number, y: rs?.hudPos?.y as number } : undefined // dernier emplacement du HUD
    const kept = { ...(rs?.autoHud === true ? { autoHud: true } : {}), ...(hudDensity ? { hudDensity } : {}), ...(hudStyle ? { hudStyle } : {}), ...(hudPos ? { hudPos } : {}) }
    const settings = Object.keys(kept).length ? { settings: kept } : {}
    return { profiles, activeProfileId: active, seasons, ...(teams.length ? { teams } : {}), ...main, ...settings }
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

/** Supprime le profil et ses sessions ; le premier profil restant devient actif si besoin. Le profil principal ne se supprime pas tant qu'il reste d'autres profils (en désigner un autre d'abord). */
export function removeProfile(d: Data, id: string): Data | null {
  if (!d.profiles.some((p) => p.id === id)) return null
  if (d.mainProfileId === id && d.profiles.length > 1) return null
  const profiles = d.profiles.filter((p) => p.id !== id)
  return { ...d, profiles, activeProfileId: d.activeProfileId === id ? (profiles[0]?.id ?? '') : d.activeProfileId }
}

/** Enregistre le MMR de départ d'un profil pour un mode (remplace l'ancien) ; null si le profil n'existe pas, le mode est inconnu ou la valeur n'est pas un entier de 0 à 3000. */
export function setProfileMmr(d: Data, id: string, mode: unknown, mmr: unknown, at: number): Data | null {
  if (!d.profiles.some((p) => p.id === id) || !RANK_MODES.includes(mode as MmrPoint['mode']) || typeof mmr !== 'number' || !Number.isInteger(mmr) || mmr < 0 || mmr > 3000) return null
  const point = { at, mode: mode as MmrPoint['mode'], mmr }
  return { ...d, profiles: d.profiles.map((p) => (p.id === id ? { ...p, mmr: [...(p.mmr ?? []).filter((x) => x.mode !== point.mode), point] } : p)) }
}

/** Désigne le profil principal (il redevient visible dans la barre latérale) ; null si le profil n'existe pas. */
export function setMainProfile(d: Data, id: string): Data | null {
  if (!d.profiles.some((p) => p.id === id)) return null
  return { ...d, mainProfileId: id, profiles: d.profiles.map((p) => (p.id === id && p.hidden ? unhidden(p) : p)) }
}

/** Masque ou affiche un profil dans la barre latérale ; null s'il n'existe pas ou si c'est le profil principal (toujours affiché). */
export function setProfileHidden(d: Data, id: string, hidden: boolean): Data | null {
  if (!d.profiles.some((p) => p.id === id) || (hidden && d.mainProfileId === id)) return null
  return { ...d, profiles: d.profiles.map((p) => (p.id !== id ? p : hidden ? { ...p, hidden: true } : unhidden(p))) }
}

function unhidden(p: Profile): Profile {
  const q = { ...p }
  delete q.hidden
  return q
}

/** Garantit un profil principal valide et visible : sinon le profil actif (ou le premier) le devient ; sans profil, le champ disparaît. */
export function ensureMain(d: Data): Data {
  const ok = (id?: string) => !!id && d.profiles.some((p) => p.id === id)
  const main = ok(d.mainProfileId) ? (d.mainProfileId as string) : ok(d.activeProfileId) ? d.activeProfileId : (d.profiles[0]?.id ?? '')
  if (!main) {
    if (d.mainProfileId === undefined) return d
    const rest = { ...d }
    delete rest.mainProfileId
    return rest
  }
  const shown = d.profiles.some((p) => p.id === main && p.hidden) ? d.profiles.map((p) => (p.id === main ? unhidden(p) : p)) : d.profiles
  return main === d.mainProfileId && shown === d.profiles ? d : { ...d, profiles: shown, mainProfileId: main }
}

/** Données au lancement de l'application : le profil principal est toujours suivi. */
export function startOnMain(d: Data): Data {
  const e = ensureMain(d)
  return e.mainProfileId && e.mainProfileId !== e.activeProfileId ? { ...e, activeProfileId: e.mainProfileId } : e
}

/** Ce qu'un effacement supprimerait, pour le message de confirmation. */
export function dataSummary(d: Data): { profiles: number; sessions: number; matches: number; archives: number; seasons: number; teams: number } {
  const sessions = d.profiles.flatMap((p) => p.sessions)
  return {
    profiles: d.profiles.length,
    sessions: sessions.length,
    matches: sessions.reduce((n, s) => n + s.matches.length, 0),
    archives: d.profiles.reduce((n, p) => n + Object.keys(p.archive ?? {}).length, 0),
    seasons: d.seasons.length,
    teams: (d.teams ?? []).length
  }
}

/** Efface l'historique de tous les profils (sessions et moyennes des saisons clôturées) ; profils, saisons, équipes et réglages restent. */
export function clearHistory(d: Data): Data {
  return { ...d, profiles: d.profiles.map(({ id, name, hidden }) => ({ id, name, sessions: [], ...(hidden ? { hidden } : {}) })) }
}

/** Repart de zéro : plus aucun profil, saison, équipe ni réglage (comme à la première installation). */
export const clearAll = (): Data => ({ profiles: [], activeProfileId: '', seasons: [] })

/** Copie des données avec la session (remplacée si même id, sinon ajoutée) dans le profil. */
export function withSession(d: Data, profileId: string, s: Session): Data {
  return {
    ...d,
    profiles: d.profiles.map((p) =>
      p.id !== profileId ? p : { ...p, sessions: p.sessions.some((x) => x.id === s.id) ? p.sessions.map((x) => (x.id === s.id ? s : x)) : [...p.sessions, s] }
    )
  }
}

/**
 * Compactage d'une saison close : dans chaque profil, ses matchs terminés avant l'instant « before » sont remplacés par des totaux par mode
 * (ajoutés à l'archive existante) ; les plus récents restent en détail. Les sessions vidées disparaissent. Irréversible ; sans effet si la saison est inconnue ou ouverte.
 */
export function compactSeason(d: Data, seasonId: string, before = Infinity): Data {
  const s = d.seasons.find((x) => x.id === seasonId)
  const r = seasonRange(d.seasons, seasonId)
  if (!s || s.end === undefined || !r) return d
  const inRange = (m: { endedAt: number }) => m.endedAt >= r[0] && m.endedAt < Math.min(r[1], before)
  const profiles = d.profiles.map((p) => {
      const taken = p.sessions.flatMap((x) => x.matches.filter(inRange))
      if (!taken.length) return p
      let teamArchive = p.teamArchive
      for (const x of p.sessions) {
        const ms = x.matches.filter(inRange)
        if (x.group && ms.length) teamArchive = addTeam(teamArchive, seasonId, x.group, p.name, ms)
      }
      return {
        ...p,
        ...(teamArchive ? { teamArchive } : {}),
        sessions: p.sessions.map((x) => ({ ...x, matches: x.matches.filter((m) => !inRange(m)) })).filter((x) => x.matches.length > 0 || x.mmr?.length),
        archive: { ...p.archive, [seasonId]: mergeModeAggs(p.archive?.[seasonId] ?? [], aggregateByMode(taken)) }
      }
  })
  return profiles.every((p, i) => p === d.profiles[i]) ? d : { ...d, profiles }
}