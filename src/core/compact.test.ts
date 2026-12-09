import { describe, expect, it } from 'vitest'
import { compactSeason, migrate, type Data } from './profiles'
import { aggregate, computeStats, computeStatsByMode } from './stats'
import { closeSeason, inSeason, parseDay } from './seasons'
import type { MatchRecord } from './types'

const d = (s: string) => parseDay(s) as number
let n = 0
const m = (endedAt: number, o: Partial<MatchRecord> = {}): MatchRecord =>
  ({ id: 'm' + n++, endedAt, won: true, score: 100, goals: 1, assists: 0, shots: 2, saves: 1, playlist: 10, ...o })
const sess = (id: string, matches: MatchRecord[]) => ({ id, startedAt: matches[0]?.endedAt ?? 0, matches })

// Saison 1 : 1er mars → 1er juin (close) ; Saison 2 ouverte
const seasons = closeSeason([{ id: 'a', name: 'S1', start: d('2026-03-01') }, { id: 'b', name: 'S2', start: d('2026-06-01') }], 'a', d('2026-06-01') - 1)!
const inS1 = [m(d('2026-03-05')), m(d('2026-04-01'), { won: false, goals: 0, playlist: 11 }), m(d('2026-05-01'), { goals: 3, shots: 4 })]
const outS = [m(d('2026-02-01')), m(d('2026-06-10'))]
const data = (): Data => ({
  profiles: [
    { id: 'p', name: 'P', sessions: [sess('s1', inS1), sess('mixte', [outS[0], m(d('2026-05-02'))]), sess('s3', [outS[1]])] },
    { id: 'q', name: 'Q', sessions: [sess('qs', [m(d('2026-04-10'))])] }
  ],
  activeProfileId: 'p',
  seasons
})

describe('agrégats', () => {
  it('stats d\'un agrégat = stats des matchs (moyennes et précision exactes)', () => {
    expect(computeStats([], [aggregate(inS1)])).toEqual(computeStats(inS1))
  })
  it('par mode : matchs + totaux archivés fusionnés', () => {
    const by = computeStatsByMode([m(d('2026-07-01'))], [{ playlist: 10, ...aggregate(inS1.filter((x) => x.playlist === 10)) }])
    expect(by.find((x) => x.playlist === 10)?.stats.matches).toBe(3)
  })
})

describe('compactage de saison', () => {
  it('remplace les matchs de la saison par des totaux par mode, sans toucher aux autres', () => {
    const before = computeStats(inSeason(data().profiles[0].sessions.flatMap((s) => s.matches), seasons, 'a'))
    const out = compactSeason(data(), 'a')
    const p = out.profiles[0]
    expect(p.sessions.map((s) => s.id)).toEqual(['mixte', 's3']) // s1 vidée → supprimée ; mixte garde son match hors saison
    expect(p.sessions[0].matches.length).toBe(1)
    expect(computeStats([], p.archive!['a'])).toEqual(before) // moyennes identiques avant / après
    expect(p.archive!['a'].map((x) => x.playlist).sort()).toEqual([10, 11])
  })
  it('chaque profil a sa propre archive', () => {
    const out = compactSeason(data(), 'a')
    expect(out.profiles[1].sessions).toEqual([]) // sa session vidée
    expect(computeStats([], out.profiles[1].archive!['a']).matches).toBe(1)
  })
  it('un second compactage s\'ajoute à l\'archive (réouverture puis nouvelle clôture)', () => {
    const once = compactSeason(data(), 'a')
    const again = compactSeason({ ...once, profiles: [{ ...once.profiles[0], sessions: [...once.profiles[0].sessions, sess('tard', [m(d('2026-05-20'))])] }, once.profiles[1]] }, 'a')
    expect(computeStats([], again.profiles[0].archive!['a']).matches).toBe(5) // 3 + 1 (mixte) + 1 (tard)
    expect(again.profiles[0].sessions.map((s) => s.id)).toEqual(['mixte', 's3']) // 'tard' vidée ; hors saison conservées
  })
  it('avant = limite : les matchs plus récents restent en détail, Total inchangé avant / après', () => {
    const all = (x: Data) => x.profiles.flatMap((p) => p.sessions.flatMap((s) => s.matches))
    const arch = (x: Data) => x.profiles.flatMap((p) => Object.values(p.archive ?? {}).flat())
    const avant = computeStats(all(data()))
    const out = compactSeason(data(), 'a', d('2026-04-15')) // seuls les matchs de mars et du 1er avril partent
    expect(all(out).filter((x) => x.endedAt < d('2026-04-15') && x.endedAt >= d('2026-03-01')).length).toBe(0)
    expect(all(out).some((x) => x.endedAt === d('2026-05-01'))).toBe(true) // mai (dans la saison, après la limite) conservé
    expect(computeStats(all(out), arch(out))).toEqual(avant) // Total (détail restant + archives) identique
    // compactage différé : un second passage plus tard termine le travail, sans double compte
    const fin = compactSeason(out, 'a', Infinity)
    expect(computeStats(all(fin), arch(fin))).toEqual(avant)
    expect(compactSeason(fin, 'a', Infinity)).toBe(fin) // idempotent : rien à refaire → même objet
  })
  it('sans effet : saison ouverte, inconnue, ou sans match', () => {
    const base = data()
    expect(compactSeason(base, 'b')).toBe(base)
    expect(compactSeason(base, 'zz')).toBe(base)
    const empty: Data = { ...base, profiles: [{ id: 'p', name: 'P', sessions: [sess('x', [m(d('2026-08-01'))])] }] }
    expect(compactSeason(empty, 'a').profiles[0]).toBe(empty.profiles[0])
  })
  it('migration : archive valide conservée, entrées invalides ignorées', () => {
    const good = { playlist: 10, matches: 2, wins: 1, goals: 3, assists: 0, shots: 5, saves: 1, score: 200 }
    const r = migrate({ profiles: [{ id: 'p', name: 'P', sessions: [], archive: { a: [good, { playlist: 'x' }], b: [{}], c: 'nope' } }] }, () => 'i')
    expect(r.profiles[0].archive).toEqual({ a: [good] })
    expect(migrate({ profiles: [{ id: 'p', name: 'P' }] }, () => 'i').profiles[0].archive).toBeUndefined()
  })
})
