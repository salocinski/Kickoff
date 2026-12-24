import type { MatchRecord, Stats } from './types'

/** Totaux exacts de matchs (les moyennes et la précision s'en déduisent) ; sert à conserver une saison sans le détail des matchs. */
export interface Agg {
  matches: number
  wins: number
  goals: number
  assists: number
  shots: number
  saves: number
  score: number
}
export interface ModeAgg extends Agg {
  playlist: number
}

const ZERO: Agg = { matches: 0, wins: 0, goals: 0, assists: 0, shots: 0, saves: 0, score: 0 }
export const mergeAgg = (a: Agg, b: Agg): Agg => ({
  matches: a.matches + b.matches, wins: a.wins + b.wins, goals: a.goals + b.goals, assists: a.assists + b.assists,
  shots: a.shots + b.shots, saves: a.saves + b.saves, score: a.score + b.score
})
export const aggregate = (matches: MatchRecord[]): Agg =>
  matches.reduce<Agg>((a, m) => mergeAgg(a, { matches: 1, wins: m.won ? 1 : 0, goals: m.goals, assists: m.assists, shots: m.shots, saves: m.saves, score: m.score }), ZERO)

/** Totaux par mode de jeu. */
export function aggregateByMode(matches: MatchRecord[]): ModeAgg[] {
  const groups = new Map<number, MatchRecord[]>()
  for (const m of matches) groups.set(m.playlist ?? 0, [...(groups.get(m.playlist ?? 0) ?? []), m])
  return [...groups].map(([playlist, ms]) => ({ playlist, ...aggregate(ms) }))
}

/** Fusionne deux listes de totaux par mode. */
export function mergeModeAggs(a: ModeAgg[], b: ModeAgg[]): ModeAgg[] {
  const out = new Map<number, ModeAgg>()
  for (const x of [...a, ...b]) out.set(x.playlist, { playlist: x.playlist, ...mergeAgg(out.get(x.playlist) ?? ZERO, x) })
  return [...out.values()]
}

export type Period = 'session' | 'day' | 'week' | 'total'

/** Début de période en heure locale : minuit pour « jour », lundi minuit pour « semaine », 0 pour « total ». */
export function periodStart(p: Exclude<Period, 'session'>, now: number): number {
  if (p === 'total') return 0
  const d = new Date(now)
  d.setHours(0, 0, 0, 0)
  if (p === 'week') d.setDate(d.getDate() - ((d.getDay() + 6) % 7)) // lundi = 0
  return d.getTime()
}

export const inPeriod = (matches: MatchRecord[], p: Exclude<Period, 'session'>, now: number): MatchRecord[] =>
  matches.filter((m) => m.endedAt >= periodStart(p, now))

export interface ModeStats {
  playlist: number
  stats: Stats
}

/** Stats par mode de jeu (matchs + totaux archivés), les modes les plus joués d'abord. */
export function computeStatsByMode(matches: MatchRecord[], extra: ModeAgg[] = []): ModeStats[] {
  return mergeModeAggs(aggregateByMode(matches), extra)
    .map((a) => ({ playlist: a.playlist, stats: statsOfAgg(a) }))
    .sort((a, b) => b.stats.matches - a.stats.matches)
}

export function statsOfAgg(a: Agg): Stats {
  const n = a.matches
  const avg = (total: number) => (n ? total / n : 0)
  return {
    matches: n,
    wins: a.wins,
    losses: n - a.wins,
    winRate: n ? a.wins / n : 0,
    avgGoals: avg(a.goals),
    avgAssists: avg(a.assists),
    avgShots: avg(a.shots),
    avgSaves: avg(a.saves),
    shotAccuracy: a.shots ? a.goals / a.shots : 0,
    avgScore: avg(a.score)
  }
}

/** Stats des matchs, plus d'éventuels totaux archivés (saisons clôturées). */
export const computeStats = (matches: MatchRecord[], extra: Agg[] = []): Stats =>
  statsOfAgg(extra.reduce(mergeAgg, aggregate(matches)))
// shortcut: les anciens matchs et les saisons compactées n'ont pas de score, ils sont ignorés.
function scoreAvg(matches: MatchRecord[], value: (f: number, a: number) => number): { avg: number; n: number } | null {
  const sc = matches.filter((m) => typeof m.goalsFor === 'number' && typeof m.goalsAgainst === 'number')
  return sc.length ? { avg: sc.reduce((t, m) => t + value(m.goalsFor!, m.goalsAgainst!), 0) / sc.length, n: sc.length } : null
}

/** Écart de buts moyen (pour − contre) sur les matchs qui ont un score ; null si aucun. */
export const goalDiff = (matches: MatchRecord[]) => scoreAvg(matches, (f, a) => f - a)

/** Buts encaissés par match sur les matchs qui ont un score ; null si aucun. */
export const goalsAgainstAvg = (matches: MatchRecord[]) => scoreAvg(matches, (_, a) => a)
