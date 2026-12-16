import type { MatchRecord, MmrPoint, Session } from './types'

export type RankMode = MmrPoint['mode']
export const RANK_MODES: RankMode[] = ['1v1', '2v2', '3v3']

/** Seuils MMR (début de chaque division) : 21 rangs (Bronze I → Grand Champion III) × 4 divisions, puis Supersonic Legend.
 *  shortcut: valeurs NON officielles (Psyonix ne les publie pas), source Omnistats « cutoffs updated Dec 1, 2026 », à revoir à chaque saison. */
export const RANK_DATA_DATE = '2026-12-01'
const ROWS: Record<RankMode, number[][]> = {
  '1v1': [
    [-100, 114, 128, 143],
    [145, 159, 178, 197],
    [215, 219, 238, 257],
    [275, 279, 298, 317],
    [335, 339, 358, 377],
    [395, 399, 418, 437],
    [455, 459, 478, 497],
    [515, 519, 538, 557],
    [575, 579, 598, 617],
    [635, 639, 658, 677],
    [695, 699, 718, 737],
    [755, 759, 778, 797],
    [815, 819, 838, 857],
    [875, 879, 898, 917],
    [934, 939, 958, 977],
    [994, 999, 1018, 1037],
    [1048, 1059, 1078, 1097],
    [1107, 1119, 1138, 1157],
    [1166, 1180, 1198, 1217],
    [1226, 1240, 1258, 1277],
    [1288, 1300, 1319, 1336]
  ],
  '2v2': [
    [-100, 119, 138, 157],
    [169, 179, 198, 217],
    [232, 239, 258, 277],
    [291, 299, 318, 337],
    [352, 359, 378, 397],
    [411, 419, 438, 457],
    [472, 479, 498, 517],
    [533, 539, 558, 577],
    [593, 599, 618, 637],
    [653, 659, 678, 697],
    [712, 719, 738, 757],
    [772, 779, 798, 817],
    [835, 844, 868, 892],
    [914, 924, 948, 972],
    [994, 1004, 1028, 1052],
    [1075, 1095, 1128, 1162],
    [1195, 1214, 1248, 1282],
    [1314, 1335, 1368, 1402],
    [1435, 1462, 1498, 1537],
    [1575, 1601, 1638, 1677],
    [1715, 1744, 1788, 1832]
  ],
  '3v3': [
    [-100, 119, 138, 157],
    [175, 179, 198, 217],
    [235, 239, 258, 277],
    [295, 299, 318, 337],
    [355, 359, 378, 397],
    [415, 419, 438, 457],
    [475, 479, 498, 517],
    [535, 539, 558, 577],
    [595, 599, 618, 637],
    [655, 659, 678, 697],
    [715, 719, 738, 757],
    [775, 779, 798, 817],
    [835, 844, 868, 892],
    [915, 924, 948, 972],
    [995, 1004, 1028, 1052],
    [1075, 1094, 1128, 1162],
    [1195, 1214, 1248, 1282],
    [1315, 1335, 1368, 1402],
    [1435, 1460, 1500, 1537],
    [1575, 1600, 1638, 1677],
    [1712, 1745, 1788, 1832]
  ]
}
const SSL: Record<RankMode, number> = { '1v1': 1341, '2v2': 1860, '3v3': 1862 }

// [clé d'icône, nom affiché]
const TIERS = [['bronze', 'Bronze'], ['silver', 'Argent'], ['gold', 'Or'], ['platinum', 'Platine'], ['diamond', 'Diamant'], ['champion', 'Champion'], ['grandchampion', 'Grand Champion']]
const ROMAN = ['I', 'II', 'III']

interface Step { icon: string; rank: string; division: number; start: number } // division 0 = Supersonic Legend
const STEPS = Object.fromEntries(RANK_MODES.map((m) => {
  const steps: Step[] = ROWS[m].flatMap((row, i) => {
    const [key, name] = TIERS[Math.floor(i / 3)]
    return row.map((start, d) => ({ icon: key + ((i % 3) + 1), rank: name + ' ' + ROMAN[i % 3], division: d + 1, start }))
  })
  steps.push({ icon: 'supersonic', rank: 'Supersonic Legend', division: 0, start: SSL[m] })
  return [m, steps]
})) as Record<RankMode, Step[]>

const label = (s: Step) => (s.division ? `${s.rank} · Div ${s.division}` : s.rank)

export interface RankInfo {
  icon: string // nom du fichier d'icône, ex. 'gold2', 'supersonic'
  rank: string // ex. « Or II »
  label: string // ex. « Or II · Div III »
  nextDivision: { label: string; points: number } | null // null pour Supersonic Legend
  nextRank: { label: string; points: number } | null
}

/** Rang, division et points restants jusqu'à la prochaine division et le prochain rang. */
export function rankInfo(mode: RankMode, mmr: number): RankInfo {
  const steps = STEPS[mode]
  let i = 0
  while (i + 1 < steps.length && steps[i + 1].start <= mmr) i++
  const cur = steps[i]
  const nd = steps[i + 1]
  const nr = steps.slice(i + 1).find((s) => s.rank !== cur.rank)
  return {
    icon: cur.icon, rank: cur.rank, label: label(cur),
    nextDivision: nd ? { label: label(nd), points: nd.start - mmr } : null,
    nextRank: nr ? { label: nr.rank, points: nr.start - mmr } : null
  }
}

export interface RankBand { icon: string; rank: string; start: number }

/** Débuts de rang (division 1, ou Supersonic Legend) utiles pour tracer une courbe entre lo et hi : le rang qui contient lo, puis ceux qui commencent avant hi. */
export function rankBands(mode: RankMode, lo: number, hi: number): RankBand[] {
  const starts = STEPS[mode].filter((s) => s.division <= 1)
  let i = 0
  while (i + 1 < starts.length && starts[i + 1].start <= lo) i++
  return starts.slice(i).filter((s, j) => j === 0 || s.start <= hi).map((s) => ({ icon: s.icon, rank: s.rank, start: s.start }))
}

/** Ajoute une valeur de MMR (entier 0..3000) à la session ; null si le mode ou la valeur est invalide.
 *  `player` : pseudo d'un coéquipier de la session de groupe ; absent ou vide = profil suivi. Un autre pseudo est refusé. */
export function addMmrPoint(s: Session, mode: unknown, mmr: unknown, at: number, player?: unknown): Session | null {
  if (!RANK_MODES.includes(mode as RankMode) || typeof mmr !== 'number' || !Number.isFinite(mmr) || mmr < 0 || mmr > 3000) return null
  const who = player === undefined || player === null || player === '' ? undefined : player
  if (who !== undefined && !(typeof who === 'string' && s.group?.mates.includes(who))) return null
  return { ...s, mmr: [...(s.mmr ?? []), { at, mode: mode as RankMode, mmr: Math.round(mmr), ...(who ? { player: who as string } : {}) }] }
}

export interface MmrSummary { mode: RankMode; first: number; last: number; delta: number; count: number }

/** Points d'un joueur : le profil suivi par défaut (sans `player`), ou un coéquipier désigné par son pseudo. */
export const mmrOf = (points: MmrPoint[] = [], player = ''): MmrPoint[] => points.filter((x) => (x.player ?? '') === player)

/** Par mode saisi : première et dernière valeur, variation (dernière − première). Un seul joueur à la fois (défaut : le profil suivi). */
export function mmrSummary(points: MmrPoint[] = [], player = ''): MmrSummary[] {
  return RANK_MODES.flatMap((mode) => {
    const p = mmrOf(points, player).filter((x) => x.mode === mode).sort((a, b) => a.at - b.at)
    return p.length ? [{ mode, first: p[0].mmr, last: p[p.length - 1].mmr, delta: p[p.length - 1].mmr - p[0].mmr, count: p.length }] : []
  })
}
// shortcut: PlaylistId classés connus (10 duel, 11 doubles, 12 solo standard, 13 standard) ; les autres modes n'ont pas de variation.
export const PLAYLIST_MODE: Record<number, RankMode> = { 10: '1v1', 11: '2v2', 12: '3v3', 13: '3v3' }

/** Nombre de joueurs par équipe selon le mode : un espace de rang par joueur. */
export const TEAM_SIZE: Record<RankMode, number> = { '1v1': 1, '2v2': 2, '3v3': 3 }

/** Modes classés d'une session : celui choisi, sinon ceux joués ou saisis (ordre 1v1, 2v2, 3v3) ; [] si aucun (mode non classé ou rien de joué). */
export function sessionRankModes(s: Session): RankMode[] {
  if (s.playlist) return PLAYLIST_MODE[s.playlist] ? [PLAYLIST_MODE[s.playlist]] : []
  const seen = new Set<RankMode>([...s.matches.map((m) => PLAYLIST_MODE[m.playlist]), ...(s.mmr ?? []).map((p) => p.mode)].filter(Boolean))
  return RANK_MODES.filter((m) => seen.has(m))
}

/** Échelle verticale de la courbe : englobe tout le palier (ex. Diamant I, II et III) du MMR le plus bas jusqu'au début
 *  du palier suivant celui du plus haut (marge de 15), pour que tous les rangs d'un palier restent visibles. */
export function rankScale(mode: RankMode, vmin: number, vmax: number): { lo: number; hi: number } {
  return { lo: tierSpan(mode, vmin).start - 15, hi: (tierSpan(mode, vmax).end ?? vmax) + 15 }
}

const tierKey = (s: Step) => s.icon.replace(/\d$/, '')

/** Palier (Bronze, Argent, Or…) contenant ce MMR : début de son premier rang et début du palier suivant (null pour Supersonic Legend). */
export function tierSpan(mode: RankMode, mmr: number): { start: number; end: number | null } {
  const steps = STEPS[mode]
  let i = 0
  while (i + 1 < steps.length && steps[i + 1].start <= mmr) i++
  const key = tierKey(steps[i])
  const first = steps.find((s) => tierKey(s) === key)!
  const next = steps.find((s) => s.start > steps[i].start && tierKey(s) !== key)
  return { start: first.start, end: next?.start ?? null }
}

/** Divisions 2 à 4 de chaque rang (la division 1 est la ligne du rang) comprises entre lo et hi. */
export function rankDivisions(mode: RankMode, lo: number, hi: number): { rank: string; division: number; start: number }[] {
  return STEPS[mode].filter((s) => s.division >= 2 && s.start >= lo && s.start <= hi).map((s) => ({ rank: s.rank, division: s.division, start: s.start }))
}

export interface MmrSuggestion { mode: RankMode; mmr: number; at: number }

/** Reprise du dernier MMR connu : pour chaque mode concerné par la session (mode choisi, sinon modes classés déjà joués)
 *  et sans saisie encore dans cette session, le dernier MMR saisi par ce joueur dans les sessions passées. Rien n'est écrit :
 *  c'est une proposition à confirmer (la valeur peut être périmée si l'on a joué hors Kickoff). */
export function mmrSuggestions(cur: Session, past: Session[], player = '', base: MmrPoint[] = []): MmrSuggestion[] {
  const played = cur.playlist ? [PLAYLIST_MODE[cur.playlist]] : cur.matches.map((m) => PLAYLIST_MODE[m.playlist])
  const have = new Set(mmrOf(cur.mmr, player).map((p) => p.mode))
  return RANK_MODES.filter((mode) => played.includes(mode) && !have.has(mode)).flatMap((mode) => {
    const last = [...past.flatMap((s) => mmrOf(s.mmr, player)), ...base].filter((p) => p.mode === mode).sort((a, b) => b.at - a.at)[0]
    return last ? [{ mode, mmr: last.mmr, at: last.at }] : []
  })
}

/** Variation de MMR par match, déduite de deux saisies consécutives du même mode : les matchs terminés entre elles
 *  se partagent la variation ; elle est portée par le dernier d'entre eux, avec le nombre de matchs couverts (span).
 *  Les matchs avant la première saisie ou après la dernière n'ont pas de variation. */
export function mmrDeltas(matches: MatchRecord[], points: MmrPoint[] = []): Map<string, { delta: number; span: number }> {
  const out = new Map<string, { delta: number; span: number }>()
  for (const mode of RANK_MODES) {
    const pts = mmrOf(points).filter((p) => p.mode === mode).sort((a, b) => a.at - b.at)
    const ms = matches.filter((m) => PLAYLIST_MODE[m.playlist] === mode)
    for (let i = 0; i + 1 < pts.length; i++) {
      const inside = ms.filter((m) => m.endedAt > pts[i].at && m.endedAt <= pts[i + 1].at).sort((a, b) => a.endedAt - b.endedAt)
      if (inside.length) out.set(inside[inside.length - 1].id, { delta: pts[i + 1].mmr - pts[i].mmr, span: inside.length })
    }
  }
  return out
}
