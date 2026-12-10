const DAY = 864e5
const MIN_SPAN = 3 * 3600e3 // une soirée de saisies s'étale sur au moins 3 h : deux saisies voisines ne sont pas étirées sur toute la colonne
const SPREAD = 0.7 // part de la colonne occupée par les points (le reste fait la marge)
const dayStart = (t: number) => { const d = new Date(t); return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime() }
const two = (n: number) => String(n).padStart(2, '0')

export interface AxisColumn { label: string; gap: number; x0: number; x1: number } // gap : jours depuis la colonne précédente (0 pour la première)
export interface DayAxis { xs: number[]; columns: AxisColumn[]; labelEvery: number; showGaps: boolean }

/** Axe des « jours joués » de la courbe de rang : une colonne de largeur égale par jour (heure locale) comptant au moins une saisie,
 *  et chaque saisie placée dans sa colonne selon l'heure. Renvoie un x par instant, dans l'ordre reçu.
 *  shortcut: échelle non proportionnelle au temps (l'écart entre deux colonnes est écrit « +N j »), dates sans année ; à reprendre si la courbe couvre plus d'un an. */
export function dayAxis(ats: number[], x0: number, x1: number): DayAxis {
  const starts = [...new Set(ats.map(dayStart))].sort((a, b) => a - b)
  const col = new Map(starts.map((s, i) => [s, i]))
  const w = (x1 - x0) / Math.max(starts.length, 1)
  const first = starts.map(() => Infinity), last = starts.map(() => -Infinity)
  ats.forEach((t) => { const i = col.get(dayStart(t))!; first[i] = Math.min(first[i], t); last[i] = Math.max(last[i], t) })
  const xs = ats.map((t) => {
    const i = col.get(dayStart(t))!, span = Math.max(last[i] - first[i], MIN_SPAN)
    return Math.round((x0 + (i + 0.5) * w + ((t - (first[i] + last[i]) / 2) / span) * SPREAD * w) * 10) / 10
  })
  const columns = starts.map((s, i) => {
    const d = new Date(s)
    return { label: `${two(d.getDate())}/${two(d.getMonth() + 1)}`, gap: i ? Math.round((s - starts[i - 1]) / DAY) : 0, x0: x0 + i * w, x1: x0 + (i + 1) * w }
  })
  // beaucoup de jours : on n'écrit qu'une date sur N, et les écarts disparaissent quand ils ne tiennent plus
  return { xs, columns, labelEvery: Math.max(1, Math.ceil(46 / w)), showGaps: w >= 44 }
}
