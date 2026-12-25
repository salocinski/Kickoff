import { mmrOf, PLAYLIST_MODE, type RankMode } from './ranks'
import type { MmrPoint, Session } from './types'

/** Joueur d'un match terminé (API Stats) : sert à retrouver sa ligne dans le tableau des scores. */
export interface RosterPlayer { name: string; team: number; score: number }
export interface Roster { id: string; won: boolean; playlist: number; team: number; players: RosterPlayer[] }
/** Une ligne lue à l'écran : variation (+x / -x) et MMR total, null si illisible ; `totals` : tous les nombres qui peuvent être ce total. */
export interface RowRead { delta: number | null; mmr: number | null; totals: number[] }

const MAX_DELTA = 60 // au-delà, c'est une erreur de lecture (ex. « --49 » lu pour « +9 »)

/** Texte d'OCR d'une ligne → variation signée et MMR. Tolère le bruit (icônes lues comme du texte, signe moins unicode). */
export function parseRow(text: string): RowRead {
  const d = /(?<![+\-−–])([+\-−–])\s*(\d{1,2})(?!\d)/.exec(text)
  const delta = d ? (d[1] === '+' ? 1 : -1) * Number(d[2]) : null
  const rest = d ? text.slice(0, d.index) + ' ' + text.slice(d.index + d[0].length) : text
  const totals = (rest.match(/(?<!\d)\d{3,4}(?!\d)/g) ?? []).map(Number)
  return { delta: delta !== null && Math.abs(delta) <= MAX_DELTA ? delta : null, mmr: totals[0] ?? null, totals }
}

/** Dernier MMR connu d'un joueur dans un mode : le plus récent parmi la session en cours, les sessions passées et le MMR de départ du profil (`base`). */
export function lastMmr(cur: Session, past: Session[], mode: RankMode, player = '', base: MmrPoint[] = []): number | undefined {
  const pts = [...[...past, cur].flatMap((s) => mmrOf(s.mmr, player)), ...base].filter((p) => p.mode === mode).sort((a, b) => b.at - a.at)
  return pts[0]?.mmr
}

/** Reprise d'office au début d'une session : pour chaque joueur suivi sans saisie dans ce mode, son dernier MMR connu (sessions passées, MMR de départ du profil). */
export function seedMmr(cur: Session, past: Session[], mode: RankMode, players: { key: string; base?: MmrPoint[] }[]): { key: string; mmr: number }[] {
  return players.flatMap((p) => {
    const mmr = mmrOf(cur.mmr, p.key).some((x) => x.mode === mode) ? undefined : lastMmr(cur, past, mode, p.key, p.base)
    return mmr === undefined ? [] : [{ key: p.key, mmr }]
  })
}

/** Rang d'une ligne dans le bloc de son équipe : les lignes sont triées par score décroissant.
 *  null si le classement est ambigu : égalité de score, ou joueur parti (lignes décalées). */
export function rowOf(r: Roster, name: string, size: number): number | null {
  const team = r.players.filter((p) => p.team === r.team).sort((a, b) => b.score - a.score)
  if (team.length !== size || new Set(team.map((p) => p.score)).size !== size) return null
  const i = team.findIndex((p) => p.name.toLowerCase() === name.toLowerCase())
  return i < 0 ? null : i
}

export interface Tracked { name: string; key: string; base?: number } // key : '' = profil suivi, sinon pseudo du coéquipier
export interface MmrUpdate { key: string; mmr: number }

const MAX_SHIFT = 30 // écart maximal attendu entre deux MMR successifs d'un joueur
const signOk = (delta: number, won: boolean): boolean => delta !== 0 && (delta > 0) === won

/** MMR d'un joueur dont la ligne est connue. D'abord le seul total voisin de la base dans le sens du résultat (la variation peut être illisible),
 *  sinon (base périmée ou absente) la variation lue, avec le total lu ou base + variation. */
function fromRow(row: RowRead, base: number | undefined, won: boolean): number | undefined {
  if (row.delta !== null && !signOk(row.delta, won)) return undefined
  if (base !== undefined) {
    const near = [...new Set(row.totals.filter((v) => v !== base && Math.abs(v - base) <= MAX_SHIFT && (v > base) === won))]
    if (near.length === 1) return near[0]
  }
  if (row.delta === null) return undefined
  return row.mmr ?? (base === undefined ? undefined : base + row.delta)
}

/** Ligne inconnue (joueur parti, égalité de score) : la seule dont un total vaut base + variation lue. */
function byBase(rows: RowRead[], base: number, won: boolean): number | undefined {
  const hits = rows.flatMap((r) => (r.delta !== null && signOk(r.delta, won) && r.totals.includes(base + r.delta) ? [base + r.delta] : []))
  return hits.length === 1 ? hits[0] : undefined
}

/** Nouveau MMR de chaque joueur suivi lisible. Rien n'est proposé si le signe contredit le résultat, ou sans total lu ni base. */
export function planMmr(r: Roster, rows: RowRead[], tracked: Tracked[], size: number): MmrUpdate[] {
  return tracked.flatMap((t) => {
    const i = rowOf(r, t.name, size)
    const present = r.players.some((p) => p.team === r.team && p.name.toLowerCase() === t.name.toLowerCase())
    const mmr = i !== null
      ? rows[i] && fromRow(rows[i], t.base, r.won)
      : present && t.base !== undefined ? byBase(rows, t.base, r.won) : undefined
    return mmr === undefined || mmr < 0 || mmr > 3000 ? [] : [{ key: t.key, mmr }]
  })
}

export const rankModeOf = (playlist: number): RankMode | undefined => PLAYLIST_MODE[playlist]
