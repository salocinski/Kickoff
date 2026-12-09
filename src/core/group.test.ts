import { describe, expect, it } from 'vitest'
import { MatchTracker } from './tracker'
import { mateMatches, memberArchive, teamAgg, teamArchiveOf, teamMatches } from './group'
import { compactSeason, migrate, type Data } from './profiles'
import { computeStats, statsOfAgg } from './stats'
import type { MatchRecord } from './types'

const P = (Name: string, TeamNum: number, g: number, sh: number) => ({ Name, TeamNum, Score: g * 100, Goals: g, Assists: 1, Shots: sh, Saves: 2 })
const feed = (t: MatchTracker, players: unknown[], playlist = 11, guid = 'g') => {
  t.handle(JSON.stringify({ Event: 'UpdateState', Data: { MatchGuid: guid, Players: players, Game: { PlaylistId: playlist } } }))
  t.handle(JSON.stringify({ Event: 'MatchEnded', Data: { MatchGuid: guid, WinnerTeamNum: 0 } }))
}

describe('MatchTracker en groupe', () => {
  it('suit les coéquipiers de la même équipe, pas les adversaires homonymes', () => {
    const got: MatchRecord[] = []
    const t = new MatchTracker('Moi', (m) => got.push(m), () => 1)
    t.setMates(['Pote'])
    feed(t, [P('Moi', 0, 2, 4), P('Pote', 0, 1, 3), P('Pote', 1, 9, 9), P('Adv', 1, 0, 1)])
    expect(got).toHaveLength(1)
    expect(got[0].mates).toEqual([{ name: 'Pote', goals: 1, assists: 1, shots: 3, saves: 2, score: 100 }])
  })
  it('sans coéquipier suivi, le match n\'a pas de champ mates', () => {
    const got: MatchRecord[] = []
    const t = new MatchTracker('Moi', (m) => got.push(m), () => 1)
    feed(t, [P('Moi', 0, 2, 4), P('Pote', 0, 1, 3)])
    expect(got[0].mates).toBeUndefined()
  })
  it('ignore les matchs d\'un autre mode quand un mode est choisi', () => {
    const got: MatchRecord[] = []
    const t = new MatchTracker('Moi', (m) => got.push(m), () => 1)
    t.setPlaylist(11)
    feed(t, [P('Moi', 0, 1, 1)], 10, 'a')
    feed(t, [P('Moi', 0, 1, 1)], 11, 'b')
    expect(got.map((m) => m.id)).toEqual(['b'])
  })
})

const M = (id: string, g: number, mg: number): MatchRecord => ({
  id, endedAt: 50, won: true, playlist: 11, score: g * 100, goals: g, assists: 1, shots: 4, saves: 1,
  mates: [{ name: 'Pote', goals: mg, assists: 2, shots: 3, saves: 0, score: mg * 100 }]
})

describe('stats de groupe', () => {
  it('mateMatches : stats du coéquipier, matchs sans lui ignorés', () => {
    const ms = [M('1', 2, 1), { ...M('2', 1, 0), mates: undefined }]
    const r = mateMatches(ms, 'pote')
    expect(r).toHaveLength(1)
    expect(r[0]).toMatchObject({ goals: 1, shots: 3, saves: 0, won: true })
  })
  it('teamMatches : somme des joueurs suivis', () => {
    expect(teamMatches([M('1', 2, 1)])[0]).toMatchObject({ goals: 3, assists: 3, shots: 7, saves: 1, score: 300 })
  })
})

describe('compactage des sessions de groupe', () => {
  const d: Data = {
    profiles: [{ id: 'p', name: 'Moi', sessions: [{ id: 's1', startedAt: 0, matches: [M('1', 2, 1), M('2', 0, 3)], group: { name: 'Duo', mates: ['Pote'] } }] }],
    activeProfileId: 'p', seasons: [{ id: 's', name: 'S', start: 0, end: 100 }]
  }
  it('garde les stats d\'équipe et de chaque joueur à l\'identique', () => {
    const before = d.profiles[0].sessions[0].matches
    const r = compactSeason(d, 's')
    const p = r.profiles[0]
    expect(p.sessions).toEqual([])
    const ta = p.teamArchive!
    expect(statsOfAgg(teamAgg(ta.s.Duo.Moi, [ta.s.Duo.Pote])[0])).toEqual(computeStats(teamMatches(before)))
    expect(statsOfAgg(ta.s.Duo.Pote[0])).toEqual(computeStats(mateMatches(before, 'Pote')))
    expect(Object.keys(memberArchive(ta, 'Duo', 'Pote'))).toEqual(['s'])
    expect(statsOfAgg(teamArchiveOf(ta, 'Duo', 'Moi').s[0])).toEqual(computeStats(teamMatches(before)))
    expect(p.archive!.s[0].matches).toBe(2) // les stats personnelles restent comptées
  })
  it('un second compactage s\'additionne sans double compte', () => {
    const once = compactSeason(d, 's', 0)
    expect(once).toBe(d)
  })
  it('la migration garde un registre valide et écarte le reste', () => {
    const ok = compactSeason(d, 's')
    const raw = JSON.parse(JSON.stringify(ok))
    raw.profiles[0].teamArchive.s.Cassé = { Moi: [{ playlist: 'x' }] }
    const m = migrate(raw, () => 'id')
    expect(Object.keys(m.profiles[0].teamArchive!.s)).toEqual(['Duo'])
  })
})
