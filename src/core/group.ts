import type { Group, MatchRecord, PlayerLine, Session } from './types'
import { aggregateByMode, mergeModeAggs, type ModeAgg } from './stats'

/** Totaux archivés des sessions de groupe : saison → équipe → pseudo → totaux par mode (le détail des matchs a été supprimé). */
export type TeamArchive = Record<string, Record<string, Record<string, ModeAgg[]>>>

/** Les matchs vus du coéquipier : ses stats à lui, même résultat. Les matchs où il est absent sont ignorés. */
export const mateMatches = (ms: MatchRecord[], name: string): MatchRecord[] =>
  ms.flatMap((m) => {
    const l = m.mates?.find((x) => x.name.toLowerCase() === name.toLowerCase())
    return l ? [{ ...m, goals: l.goals, assists: l.assists, shots: l.shots, saves: l.saves, score: l.score, mates: undefined }] : []
  })

export interface RecentTeam { name: string; mateIds: string[] }

/** Équipes déjà jouées (sessions de groupe), plus récentes d'abord, sans doublon (nom + coéquipiers), limitées à `max`.
 *  Les coéquipiers sont retrouvés par pseudo parmi `profiles` ; un pseudo sans profil est ignoré, et une équipe sans aucun profil connu est écartée. */
export function recentTeams(history: Session[], profiles: { id: string; name: string }[], max = 5): RecentTeam[] {
  const seen = new Set<string>()
  const out: RecentTeam[] = []
  for (const s of [...history].sort((a, b) => b.startedAt - a.startedAt)) {
    if (!s.group) continue
    const mateIds = s.group.mates.flatMap((n) => profiles.find((p) => p.name.toLowerCase() === n.toLowerCase())?.id ?? [])
    if (mateIds.length === 0) continue
    const key = s.group.name + '|' + [...mateIds].sort().join(',')
    if (seen.has(key)) continue
    seen.add(key)
    out.push({ name: s.group.name, mateIds })
    if (out.length === max) break
  }
  return out
}

type Sums = Pick<PlayerLine, 'goals' | 'assists' | 'shots' | 'saves' | 'score'>

/** Les matchs vus de l'équipe : stats de tous les joueurs suivis additionnées, même résultat. */
export const teamMatches = (ms: MatchRecord[]): MatchRecord[] =>
  ms.map((m) => {
    const t = (m.mates ?? []).reduce<Sums>((a, l) => ({ goals: a.goals + l.goals, assists: a.assists + l.assists, shots: a.shots + l.shots, saves: a.saves + l.saves, score: a.score + l.score }), m)
    return { ...m, goals: t.goals, assists: t.assists, shots: t.shots, saves: t.saves, score: t.score, mates: undefined }
  })

/** Totaux d'équipe : matchs et victoires du joueur principal, plus les buts, passes, tirs, arrêts et points des coéquipiers. */
export function teamAgg(self: ModeAgg[], mates: ModeAgg[][]): ModeAgg[] {
  return self.map((a) => {
    const o = mates.flatMap((l) => l.filter((x) => x.playlist === a.playlist))
    const sum = (k: 'goals' | 'assists' | 'shots' | 'saves' | 'score') => o.reduce((n, x) => n + x[k], a[k])
    return { ...a, goals: sum('goals'), assists: sum('assists'), shots: sum('shots'), saves: sum('saves'), score: sum('score') }
  })
}

/** Ajoute au registre les matchs d'une session de groupe (joueur principal + coéquipiers), additionnés à l'existant. */
export function addTeam(ta: TeamArchive | undefined, seasonId: string, g: Group, selfName: string, ms: MatchRecord[]): TeamArchive {
  const cur = ta?.[seasonId]?.[g.name] ?? {}
  const members: Record<string, ModeAgg[]> = { ...cur }
  const add = (name: string, list: MatchRecord[]) => { members[name] = mergeModeAggs(members[name] ?? [], aggregateByMode(list)) }
  add(selfName, ms)
  for (const m of g.mates) add(m, mateMatches(ms, m))
  return { ...ta, [seasonId]: { ...ta?.[seasonId], [g.name]: members } }
}

/** Totaux archivés d'un membre de l'équipe : saison → totaux par mode. */
export const memberArchive = (ta: TeamArchive, team: string, member: string): Record<string, ModeAgg[]> =>
  Object.fromEntries(Object.entries(ta).flatMap(([sid, teams]) => (teams[team]?.[member] ? [[sid, teams[team][member]]] : [])))

/** Totaux archivés de l'équipe entière : saison → totaux par mode. */
export const teamArchiveOf = (ta: TeamArchive, team: string, self: string): Record<string, ModeAgg[]> =>
  Object.fromEntries(Object.entries(ta).flatMap(([sid, teams]) => {
    const t = teams[team]
    return t?.[self] ? [[sid, teamAgg(t[self], Object.entries(t).filter(([n]) => n !== self).map(([, l]) => l))]] : []
  }))