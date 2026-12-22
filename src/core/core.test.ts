import { describe, expect, it } from 'vitest'
import { computeStats, computeStatsByMode, goalDiff, goalsAgainstAvg, inPeriod, periodStart } from './stats'
import { MatchTracker } from './tracker'
import { recentTeams } from './group'
import type { MatchRecord, Session } from './types'

const rec = (o: Partial<MatchRecord>): MatchRecord => ({
  id: 'x', endedAt: 0, won: true, score: 0, goals: 0, assists: 0, shots: 0, saves: 0, playlist: 10, ...o
})

describe('périodes', () => {
  const at = (y: number, mo: number, d: number, h = 12) => new Date(y, mo - 1, d, h).getTime()
  const now = at(2026, 12, 9, 15) // mercredi

  it('début : minuit pour le jour, lundi pour la semaine (dimanche → lundi précédent), 0 pour le total', () => {
    expect(periodStart('day', now)).toBe(at(2026, 12, 9, 0))
    expect(periodStart('week', now)).toBe(at(2026, 12, 7, 0))
    expect(periodStart('week', at(2026, 12, 13))).toBe(at(2026, 12, 7, 0)) // dimanche
    expect(periodStart('week', at(2026, 12, 7, 0))).toBe(at(2026, 12, 7, 0)) // lundi minuit pile
    expect(periodStart('total', now)).toBe(0)
  })
  it('filtre les matchs selon la période', () => {
    const ms = [rec({ id: 'a', endedAt: at(2026, 12, 9, 9) }), rec({ id: 'b', endedAt: at(2026, 12, 8) }), rec({ id: 'c', endedAt: at(2026, 12, 6) })]
    expect(inPeriod(ms, 'day', now).map((m) => m.id)).toEqual(['a'])
    expect(inPeriod(ms, 'week', now).map((m) => m.id)).toEqual(['a', 'b'])
    expect(inPeriod(ms, 'total', now).map((m) => m.id)).toEqual(['a', 'b', 'c'])
  })
})

describe('computeStatsByMode', () => {
  it('groupe par playlist, le plus joué d’abord ; vieux enregistrements sans playlist → 0', () => {
    const old = { ...rec({}), playlist: undefined } as unknown as MatchRecord
    const r = computeStatsByMode([rec({ playlist: 11 }), rec({ playlist: 10 }), rec({ playlist: 10, won: false }), old])
    expect(r.map((x) => [x.playlist, x.stats.matches])).toEqual([[10, 2], [11, 1], [0, 1]])
    expect(computeStatsByMode([])).toEqual([])
  })
})

describe('computeStats', () => {
  it('vide : tout à 0 sans NaN', () => {
    expect(computeStats([])).toEqual({
      matches: 0, wins: 0, losses: 0, winRate: 0, avgGoals: 0, avgAssists: 0, avgShots: 0, avgSaves: 0, shotAccuracy: 0, avgScore: 0
    })
  })
  it('calcule ratio et moyennes', () => {
    const s = computeStats([
      rec({ won: true, goals: 2, assists: 1, shots: 4, score: 400 }),
      rec({ won: false, goals: 0, assists: 1, shots: 2, score: 200 }),
      rec({ won: true, goals: 1, assists: 0, shots: 3, score: 300 })
    ])
    expect(s.wins).toBe(2)
    expect(s.losses).toBe(1)
    expect(s.winRate).toBeCloseTo(2 / 3)
    expect(s.avgGoals).toBeCloseTo(1)
    expect(s.avgAssists).toBeCloseTo(2 / 3)
    expect(s.avgShots).toBeCloseTo(3)
    expect(s.avgScore).toBeCloseTo(300)
    expect(s.avgSaves).toBeCloseTo(0)
    expect(s.shotAccuracy).toBeCloseTo(3 / 9) // 3 buts sur 9 tirs, pas la moyenne des ratios
  })
  it('arrêts moyens ; précision 0 sans tir', () => {
    const s = computeStats([rec({ saves: 3, shots: 0, goals: 0 }), rec({ saves: 1, shots: 0, goals: 0 })])
    expect(s.avgSaves).toBe(2)
    expect(s.shotAccuracy).toBe(0)
  })
})

const update = (guid: string, players: object[], playlist?: number) =>
  JSON.stringify({ Event: 'UpdateState', Data: { MatchGuid: guid, Players: players, Game: { PlaylistId: playlist } } })
const ended = (guid: string, winner: number, asString = false) => {
  const d = { MatchGuid: guid, WinnerTeamNum: winner }
  return JSON.stringify({ Event: 'MatchEnded', Data: asString ? JSON.stringify(d) : d })
}

describe('goalsAgainstAvg', () => {
  it('buts encaissés par match, matchs sans score ignorés ; null sans score', () => {
    expect(goalsAgainstAvg([rec({ goalsFor: 3, goalsAgainst: 1 }), rec({ goalsFor: 0, goalsAgainst: 2 }), rec({})])).toEqual({ avg: 1.5, n: 2 })
    expect(goalsAgainstAvg([rec({})])).toBeNull()
  })
})

describe('goalDiff', () => {
  it('moyenne (pour − contre) sur les matchs avec score ; null sans score', () => {
    expect(goalDiff([rec({ goalsFor: 3, goalsAgainst: 1 }), rec({ goalsFor: 0, goalsAgainst: 2 }), rec({})])).toEqual({ avg: 0, n: 2 })
    expect(goalDiff([rec({ goalsFor: 4, goalsAgainst: 2 })])).toEqual({ avg: 2, n: 1 })
    expect(goalDiff([rec({})])).toBeNull()
    expect(goalDiff([])).toBeNull()
  })
})

describe('MatchTracker', () => {
  const me = { Name: 'Moi', TeamNum: 0, Score: 350, Goals: 2, Assists: 1, Shots: 5, Saves: 1 }
  const other = { Name: 'Autre', TeamNum: 1, Score: 100, Goals: 0, Assists: 0, Shots: 1, Saves: 0 }

  it('enregistre le score des équipes du point de vue du joueur (équipe orange)', () => {
    const out: MatchRecord[] = []
    const t = new MatchTracker('autre', (m) => out.push(m))
    const teams = (b: number, o: number) => JSON.stringify({ Event: 'UpdateState', Data: { MatchGuid: 'g9', Players: [me, other], Game: { PlaylistId: 10, Teams: [{ TeamNum: 0, Score: b }, { TeamNum: 1, Score: o }] } } })
    t.handle(teams(1, 0))
    t.handle(teams(3, 1))
    t.handle(ended('g9', 0))
    expect(out[0]).toMatchObject({ won: false, goalsFor: 1, goalsAgainst: 3 })
  })
  it('sans score dans le flux : pas de goalsFor ni goalsAgainst', () => {
    const out: MatchRecord[] = []
    const t = new MatchTracker('moi', (m) => out.push(m))
    t.handle(update('g8', [me, other], 10))
    t.handle(ended('g8', 0))
    expect(out[0]).not.toHaveProperty('goalsFor')
  })
  it('enregistre une victoire avec la dernière ligne du joueur (pseudo insensible à la casse)', () => {
    const out: MatchRecord[] = []
    const t = new MatchTracker('moi', (m) => out.push(m), () => 42)
    t.handle(update('g1', [{ ...me, Goals: 1 }, other]))
    t.handle(update('g1', [me, other], 11))
    t.handle(ended('g1', 0))
    expect(out).toEqual([{ id: 'g1', endedAt: 42, won: true, score: 350, goals: 2, assists: 1, shots: 5, saves: 1, playlist: 11 }])
  })
  it('playlist 0 si le jeu ne l’envoie pas', () => {
    const out: MatchRecord[] = []
    const t = new MatchTracker('Moi', (m) => out.push(m))
    t.handle(update('g5', [me, other]))
    t.handle(ended('g5', 0))
    expect(out[0].playlist).toBe(0)
  })
  it('défaite si l’autre équipe gagne ; Data en chaîne JSON acceptée', () => {
    const out: MatchRecord[] = []
    const t = new MatchTracker('Moi', (m) => out.push(m))
    t.handle(update('g2', [me, other]))
    t.handle(ended('g2', 1, true))
    expect(out[0].won).toBe(false)
  })
  it('ignore match abandonné, joueur absent et JSON invalide', () => {
    const out: MatchRecord[] = []
    const t = new MatchTracker('Moi', (m) => out.push(m))
    t.handle('pas du json')
    t.handle(update('g3', [me]))
    t.handle(JSON.stringify({ Event: 'MatchDestroyed', Data: { MatchGuid: 'g3' } }))
    t.handle(ended('g3', 0))
    t.handle(update('g4', [other]))
    t.handle(ended('g4', 1))
    expect(out).toEqual([])
  })
})
describe('recentTeams', () => {
  const profiles = [{ id: 'p1', name: 'Marc' }, { id: 'p2', name: 'Lea' }]
  const grp = (id: string, startedAt: number, name: string, mates: string[]): Session => ({ id, startedAt, matches: [], group: { name, mates } })
  it('plus récentes d\'abord, sans doublon, jusqu\'à la limite', () => {
    const h = [grp('a', 1, 'Duo', ['Marc']), grp('b', 3, 'Duo', ['marc']), grp('c', 2, 'Trio', ['Marc', 'Lea']), { id: 's', startedAt: 9, matches: [] } as Session]
    expect(recentTeams(h, profiles)).toEqual([{ name: 'Duo', mateIds: ['p1'] }, { name: 'Trio', mateIds: ['p1', 'p2'] }])
    expect(recentTeams(h, profiles, 1)).toEqual([{ name: 'Duo', mateIds: ['p1'] }])
  })
  it('même nom mais coéquipiers différents : deux équipes', () => {
    const h = [grp('a', 2, 'Duo', ['Marc']), grp('b', 1, 'Duo', ['Lea'])]
    expect(recentTeams(h, profiles).map((t) => t.mateIds)).toEqual([['p1'], ['p2']])
  })
  it('pseudo sans profil ignoré ; équipe sans aucun profil connu écartée', () => {
    const h = [grp('a', 2, 'Fantome', ['Inconnu']), grp('b', 1, 'Mix', ['Inconnu', 'Lea'])]
    expect(recentTeams(h, profiles)).toEqual([{ name: 'Mix', mateIds: ['p2'] }])
  })
})
