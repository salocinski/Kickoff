import type { MatchRecord } from './types'

export interface Season {
  id: string
  name: string
  start: number // début (ms, heure locale du jour choisi)
  end?: number // clôture explicite (ms, exclue) ; absente : la saison finit au début de la suivante
}

const MAX_NAME = 64
export const sortSeasons = (s: Season[]): Season[] => [...s].sort((a, b) => a.start - b.start)

/** « AAAA-MM-JJ » → minuit local de ce jour ; null si le texte ou la date est invalide (ex. 2026-02-30). */
export function parseDay(text: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text)
  if (!m) return null
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])]
  const t = new Date(y, mo - 1, d)
  return t.getFullYear() === y && t.getMonth() === mo - 1 && t.getDate() === d ? t.getTime() : null
}

/** Ajoute une saison ; null si le nom est vide ou déjà pris (casse ignorée), ou si la date est invalide ou déjà utilisée. */
export function addSeason(seasons: Season[], name: string, start: number, id: string): Season[] | null {
  const n = String(name ?? '').trim().slice(0, MAX_NAME)
  if (!n || !Number.isFinite(start)) return null
  if (seasons.some((s) => s.start === start || s.name.toLowerCase() === n.toLowerCase())) return null
  return sortSeasons([...seasons, { id, name: n, start }])
}

export const removeSeason = (seasons: Season[], id: string): Season[] | null =>
  seasons.some((s) => s.id === id) ? seasons.filter((s) => s.id !== id) : null

/** [début, fin[ de la saison : fin = clôture, ou début de la suivante, le plus tôt des deux ; sinon ouverte (Infinity). */
export function seasonRange(seasons: Season[], id: string): [number, number] | null {
  const sorted = sortSeasons(seasons)
  const i = sorted.findIndex((s) => s.id === id)
  return i < 0 ? null : [sorted[i].start, Math.min(sorted[i].end ?? Infinity, sorted[i + 1]?.start ?? Infinity)]
}

/** Matchs terminés dans la saison (un match appartient à la saison où il se termine). */
export function inSeason(matches: MatchRecord[], seasons: Season[], id: string): MatchRecord[] {
  const r = seasonRange(seasons, id)
  return r ? matches.filter((m) => m.endedAt >= r[0] && m.endedAt < r[1]) : []
}

/** Saison en cours à l'instant donné : la dernière commencée ; undefined si aucune n'a commencé. */
export const currentSeason = (seasons: Season[], now: number): Season | undefined =>
  sortSeasons(seasons).filter((s) => s.start <= now).pop()

/** Saison active : la dernière commencée, si elle n'est pas close. */
export function activeSeason(seasons: Season[], now: number): Season | undefined {
  const s = currentSeason(seasons, now)
  return s && s.end === undefined ? s : undefined
}

/** Clôture la saison à l'instant donné ; null si inconnue, déjà close, ou instant antérieur à son début. */
export function closeSeason(seasons: Season[], id: string, now: number): Season[] | null {
  const s = seasons.find((x) => x.id === id)
  if (!s || s.end !== undefined || now <= s.start) return null
  return seasons.map((x) => (x.id === id ? { ...x, end: now } : x))
}

/** Rouvre une saison close (retire la clôture) ; null si inconnue ou non close. */
export function reopenSeason(seasons: Season[], id: string): Season[] | null {
  const s = seasons.find((x) => x.id === id)
  if (!s || s.end === undefined) return null
  return seasons.map((x) => (x.id === id ? { id: x.id, name: x.name, start: x.start } : x))
}
