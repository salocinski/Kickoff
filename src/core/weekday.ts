import { computeStats } from './stats'
import type { MatchRecord, Stats } from './types'

export const WEEKDAYS = ['Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi', 'Dimanche']
/** En dessous, l'échantillon est trop faible pour conclure. */
export const MIN_MATCHES = 5

export interface DayStats { day: number; name: string; stats: Stats } // day : 0 = lundi … 6 = dimanche

/** Stats par jour de la semaine (heure locale de fin de match), du lundi au dimanche ; un jour sans match a des stats à zéro. */
export function byWeekday(matches: MatchRecord[]): DayStats[] {
  return WEEKDAYS.map((name, day) => ({
    day, name,
    stats: computeStats(matches.filter((m) => (new Date(m.endedAt).getDay() + 6) % 7 === day))
  }))
}

/** Meilleur jour (taux de victoires) parmi ceux qui ont assez de matchs ; null si aucun. */
export function bestDay(days: DayStats[]): DayStats | null {
  return days.filter((d) => d.stats.matches >= MIN_MATCHES).reduce<DayStats | null>((b, d) => (!b || d.stats.winRate > b.stats.winRate ? d : b), null)
}
