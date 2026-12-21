import { tierSpan, type RankMode } from './ranks'
import type { MatchRecord, MmrPoint } from './types'

/** Avancement (0 à 1) dans le palier du MMR, pour l'anneau et la barre du mini-HUD ; 1 au sommet (Supersonic Legend). */
export function tierProgress(mode: RankMode, mmr: number): number {
  const { start, end } = tierSpan(mode, mmr)
  if (end === null) return 1
  return Math.min(1, Math.max(0, (mmr - start) / (end - start)))
}

/** Variation du dernier point MMR par rapport au précédent du même mode ; null s'il n'y en a pas (points d'un seul joueur, ordre chronologique). */
export function lastDelta(points: MmrPoint[]): number | null {
  const last = points[points.length - 1]
  const prev = last ? points.slice(0, -1).reverse().find((p) => p.mode === last.mode) : undefined
  return last && prev ? last.mmr - prev.mmr : null
}

/** Série en cours : nombre de matchs consécutifs de même résultat en fin de liste, avec ce résultat. */
export function streak(matches: MatchRecord[]): { won: boolean; n: number } | null {
  const last = matches[matches.length - 1]
  if (!last) return null
  let n = 0
  for (let i = matches.length - 1; i >= 0 && matches[i].won === last.won; i--) n++
  return { won: last.won, n }
}
