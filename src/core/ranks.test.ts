import { describe, expect, it } from 'vitest'
import { addMmrPoint, mmrOf, mmrSuggestions, mmrSummary, rankScale, rankDivisions, tierSpan, sessionRankModes, TEAM_SIZE, RANK_MODES, rankInfo, rankBands, mmrDeltas } from './ranks'
import type { MatchRecord, Session } from './types'

const S: Session = { id: 's', startedAt: 0, matches: [] }

describe('rankInfo', () => {
  it('place un MMR sur la bonne division, bornes comprises (2v2)', () => {
    expect(rankInfo('2v2', 472).label).toBe('Or I · Div 1')
    expect(rankInfo('2v2', 471).label).toBe('Argent III · Div 4')
    expect(rankInfo('2v2', 479).label).toBe('Or I · Div 2')
  })
  it('donne les points restants jusqu\'à la prochaine division et le prochain rang', () => {
    const r = rankInfo('2v2', 472)
    expect(r.icon).toBe('gold1')
    expect(r.nextDivision).toEqual({ label: 'Or I · Div 2', points: 7 })
    expect(r.nextRank).toEqual({ label: 'Or II', points: 61 })
  })
  it('en dernière division, la prochaine division est le rang suivant', () => {
    const r = rankInfo('3v3', 517) // Or I Div 4
    expect(r.nextDivision).toEqual({ label: 'Or II · Div 1', points: 18 })
    expect(r.nextRank).toEqual({ label: 'Or II', points: 18 })
  })
  it('Supersonic Legend : plus de palier ; 1 point avant, tout est proche', () => {
    expect(rankInfo('2v2', 1860)).toMatchObject({ icon: 'supersonic', rank: 'Supersonic Legend', nextDivision: null, nextRank: null })
    expect(rankInfo('2v2', 3000).nextRank).toBeNull()
    expect(rankInfo('2v2', 1859).nextRank).toEqual({ label: 'Supersonic Legend', points: 1 })
  })
  it('1v1 a ses propres seuils', () => {
    expect(rankInfo('1v1', 1341).icon).toBe('supersonic')
    expect(rankInfo('1v1', 994).label).toBe('Champion I · Div 1')
  })
  it('un MMR sous le plancher reste en Bronze I', () => {
    expect(rankInfo('1v1', -500).label).toBe('Bronze I · Div 1')
  })
  it('les seuils sont strictement croissants (garde-fou contre une faute de saisie des données)', () => {
    for (const m of RANK_MODES) {
      let prev = -Infinity
      for (let mmr = -100; mmr <= 2000; mmr++) {
        const r = rankInfo(m, mmr)
        const p = r.nextDivision ? mmr + r.nextDivision.points : Infinity
        expect(p).toBeGreaterThan(mmr)
        expect(p).toBeGreaterThanOrEqual(prev)
        prev = Math.min(p, prev === -Infinity ? p : prev)
      }
    }
  })
})

describe('addMmrPoint', () => {
  it('arrondit et ajoute un point daté', () => {
    expect(addMmrPoint(S, '2v2', 1042.6, 5)?.mmr).toEqual([{ at: 5, mode: '2v2', mmr: 1043 }])
  })
  it('refuse mode inconnu, valeur hors plage ou non numérique', () => {
    expect(addMmrPoint(S, '4v4', 1000, 1)).toBeNull()
    expect(addMmrPoint(S, '1v1', -1, 1)).toBeNull()
    expect(addMmrPoint(S, '1v1', 3001, 1)).toBeNull()
    expect(addMmrPoint(S, '1v1', '1000', 1)).toBeNull()
    expect(addMmrPoint(S, '1v1', NaN, 1)).toBeNull()
  })
})

describe('compactage', () => {
  it('garde une session compactée qui porte des valeurs de MMR', async () => {
    const { compactSeason } = await import('./profiles')
    const m = (id: string) => ({ id, endedAt: 50, won: true, score: 1, goals: 1, assists: 0, shots: 1, saves: 0, playlist: 10 })
    const d = { profiles: [{ id: 'p', name: 'x', sessions: [
      { id: 'a', startedAt: 0, matches: [m('1')], mmr: [{ at: 1, mode: '1v1' as const, mmr: 900 }] },
      { id: 'b', startedAt: 0, matches: [m('2')] }
    ] }], activeProfileId: 'p', seasons: [{ id: 's', name: 'S', start: 0, end: 100 }] }
    const r = compactSeason(d, 's', Infinity)
    expect(r.profiles[0].sessions.map((s) => s.id)).toEqual(['a'])
    expect(r.profiles[0].sessions[0].matches).toEqual([])
  })
})

describe('mmrSummary', () => {
  it('donne première, dernière valeur et variation par mode, dans l\'ordre 1v1/2v2/3v3', () => {
    const s = [
      { at: 3, mode: '3v3' as const, mmr: 900 },
      { at: 1, mode: '2v2' as const, mmr: 1000 },
      { at: 2, mode: '2v2' as const, mmr: 985 },
      { at: 4, mode: '2v2' as const, mmr: 1020 }
    ]
    expect(mmrSummary(s)).toEqual([
      { mode: '2v2', first: 1000, last: 1020, delta: 20, count: 3 },
      { mode: '3v3', first: 900, last: 900, delta: 0, count: 1 }
    ])
    expect(mmrSummary()).toEqual([])
  })

  it('rankBands : rang qui contient le bas de la courbe, puis les rangs suivants jusqu\'au haut', () => {
    const b = rankBands('2v2', 1100, 1500)
    expect(b.map((x) => x.rank)).toEqual(['Champion I', 'Champion II', 'Champion III', 'Grand Champion I'])
    expect(b[1].start).toBe(1195)
    expect(rankBands('2v2', 1100, 1100)).toHaveLength(1)
    expect(rankBands('1v1', 1400, 1500).map((x) => x.icon)).toEqual(['supersonic'])
  })

  describe('mmrDeltas', () => {
    const mm = (id: string, endedAt: number, playlist = 11) => ({ id, endedAt, won: true, score: 0, goals: 0, assists: 0, shots: 0, saves: 0, playlist })
    const pt = (at: number, mmr: number, mode: '1v1' | '2v2' | '3v3' = '2v2') => ({ at, mode, mmr })

    it('un match entre deux saisies : variation exacte ; avant la première et après la dernière : rien', () => {
      const d = mmrDeltas([mm('a', 5), mm('b', 15), mm('c', 35)], [pt(10, 1000), pt(20, 1012), pt(30, 1000)])
      expect([...d.entries()]).toEqual([['b', { delta: 12, span: 1 }]])
    })
    it('plusieurs matchs entre deux saisies : la variation est portée par le dernier, avec le nombre de matchs', () => {
      const d = mmrDeltas([mm('a', 12), mm('b', 14), mm('c', 18)], [pt(10, 1000), pt(20, 986)])
      expect(d.get('c')).toEqual({ delta: -14, span: 3 })
      expect(d.has('a')).toBe(false)
    })
    it('par mode : une saisie 2v2 ne change pas un match 3v3 ; mode non classé ignoré', () => {
      const d = mmrDeltas([mm('a', 15, 13), mm('b', 15, 4)], [pt(10, 1000), pt(20, 1020)])
      expect(d.size).toBe(0)
    })
    it('sans saisie : aucune variation', () => {
      expect(mmrDeltas([mm('a', 1)], undefined).size).toBe(0)
    })
  })

  // KIC-46 : un espace de rang par joueur selon le mode de la session
  describe('sessionRankModes', () => {
    const m = (playlist: number) => ({ playlist }) as MatchRecord
    it('mode choisi : ce mode seul, même sans match', () => {
      expect(sessionRankModes({ ...S, playlist: 11 })).toEqual(['2v2'])
      expect(sessionRankModes({ ...S, playlist: 13 })).toEqual(['3v3']) // Standard compte pour le 3v3
    })
    it('mode non classé choisi : aucun mode', () => {
      expect(sessionRankModes({ ...S, playlist: 2 })).toEqual([])
    })
    it('tous les modes : modes joués ou saisis, dans l\'ordre 1v1, 2v2, 3v3, sans doublon', () => {
      const s: Session = { ...S, matches: [m(12), m(11), m(11), m(99)], mmr: [{ at: 1, mode: '1v1', mmr: 900 }] }
      expect(sessionRankModes(s)).toEqual(['1v1', '2v2', '3v3'])
    })
    it('rien joué ni saisi : aucun mode', () => {
      expect(sessionRankModes(S)).toEqual([])
    })
    it('un espace par joueur : 1, 2 puis 3', () => {
      expect(RANK_MODES.map((x) => TEAM_SIZE[x])).toEqual([1, 2, 3])
    })
  })

  // KIC-43 / KIC-47 : la courbe montre tous les rangs du palier courant, avec les divisions
  describe('rankScale', () => {
    it('une seule saisie : englobe tout le palier (Champion I, II, III) et le début du suivant', () => {
      const { lo, hi } = rankScale('2v2', 1102, 1102) // palier Champion : 1075 → Grand Champion I (1435)
      expect(lo).toBe(1075 - 15)
      expect(hi).toBe(1435 + 15)
      const names = rankBands('2v2', lo, hi).filter((b) => b.start >= lo && b.start <= hi).map((b) => b.rank)
      expect(names).toEqual(['Champion I', 'Champion II', 'Champion III', 'Grand Champion I'])
    })
    it('plage large : du début du palier le plus bas au début du palier suivant le plus haut', () => {
      const { lo, hi } = rankScale('2v2', 700, 1300) // Argent... (début palier de 700) → Grand Champion I
      expect(lo).toBeLessThanOrEqual(700 - 15)
      expect(hi).toBe(1435 + 15)
    })
    it('Supersonic Legend : pas de palier au-dessus, marge seule', () => {
      expect(rankScale('2v2', 1900, 1900).hi).toBe(1915)
    })
  })

  describe('tierSpan / rankDivisions', () => {
    it('palier : début du premier rang et début du palier suivant', () => {
      expect(tierSpan('2v2', 1102)).toEqual({ start: 1075, end: 1435 })
      expect(tierSpan('2v2', 1900)).toEqual({ start: 1860, end: null })
    })
    it('divisions 2 à 4 de chaque rang dans la plage, sans la division 1', () => {
      const d = rankDivisions('2v2', 1075, 1195)
      expect(d.map((x) => [x.rank, x.division, x.start])).toEqual([['Champion I', 2, 1095], ['Champion I', 3, 1128], ['Champion I', 4, 1162]])
    })
  })

  // KIC-44 : reprise du dernier MMR connu au lancement d'une session
  describe('mmrSuggestions', () => {
    const p = (at: number, mmr: number, mode: '1v1' | '2v2' | '3v3' = '2v2', player?: string) => ({ at, mode, mmr, ...(player ? { player } : {}) })
    const past = (mmr: ReturnType<typeof p>[]): Session => ({ ...S, id: 'p', mmr })
    const cur = (o: Partial<Session> = {}): Session => ({ ...S, id: 'c', playlist: 11, ...o })
    const game = (playlist: number) => ({ id: 'm' + playlist, endedAt: 1, won: true, score: 0, goals: 0, assists: 0, shots: 0, saves: 0, playlist })

    it('propose la valeur la plus récente du mode choisi, pas celle des autres modes', () => {
      const h = [past([p(10, 900), p(30, 1100), p(20, 1000), p(40, 700, '3v3')])]
      expect(mmrSuggestions(cur(), h)).toEqual([{ mode: '2v2', mmr: 1100, at: 30 }])
    })
    it('rien si la session a déjà une saisie pour ce mode, ou sans historique, ou mode non classé', () => {
      const h = [past([p(10, 900)])]
      expect(mmrSuggestions(cur({ mmr: [p(50, 950)] }), h)).toEqual([])
      expect(mmrSuggestions(cur(), [])).toEqual([])
      expect(mmrSuggestions(cur({ playlist: 6 }), h)).toEqual([])
    })
    it('tous les modes : seulement les modes classés déjà joués dans la session', () => {
      const h = [past([p(10, 900), p(11, 800, '1v1'), p(12, 1200, '3v3')])]
      const c = cur({ playlist: 0, matches: [game(11), game(12), game(6)] })
      expect(mmrSuggestions(c, h).map((x) => x.mode)).toEqual(['2v2', '3v3'])
      expect(mmrSuggestions(cur({ playlist: 0 }), h)).toEqual([]) // aucun match joué : rien à proposer
    })
    it('par joueur : un coéquipier ne reprend que ses propres valeurs', () => {
      const h = [past([p(10, 900), p(20, 1300, '2v2', 'Bob')])]
      expect(mmrSuggestions(cur(), h).map((x) => x.mmr)).toEqual([900])
      expect(mmrSuggestions(cur(), h, 'Bob').map((x) => x.mmr)).toEqual([1300])
      expect(mmrSuggestions(cur(), h, 'Zed')).toEqual([])
    })
  })

  // KIC-42 : en session de groupe, le MMR de chaque joueur est suivi séparément
  describe('MMR par joueur (session de groupe)', () => {
    const G: Session = { ...S, group: { name: 'Duo', mates: ['Bob'] } }
    const moi = addMmrPoint(G, '2v2', 1100, 10)!
    const duo = addMmrPoint(moi, '2v2', 900, 20, 'Bob')!

    it("la saisie d'un coéquipier ne modifie pas le MMR du profil suivi", () => {
      expect(mmrSummary(duo.mmr).map((x) => x.last)).toEqual([1100]) // avant le correctif : 900
      expect(mmrSummary(duo.mmr, 'Bob').map((x) => x.last)).toEqual([900])
    })
    it('chaque joueur garde sa propre première valeur et sa variation', () => {
      const maj = addMmrPoint(addMmrPoint(duo, '2v2', 1120, 30)!, '2v2', 950, 40, 'Bob')!
      expect(mmrSummary(maj.mmr)[0]).toMatchObject({ first: 1100, last: 1120, delta: 20 })
      expect(mmrSummary(maj.mmr, 'Bob')[0]).toMatchObject({ first: 900, last: 950, delta: 50 })
    })
    it('les variations par match ne comptent que le profil suivi', () => {
      const mt = { id: 'm', playlist: 11, endedAt: 15 } as unknown as MatchRecord
      const d = mmrDeltas([mt], addMmrPoint(duo, '2v2', 1111, 25)!.mmr)
      expect(d.get('m')).toEqual({ delta: 11, span: 1 })
    })
    it('refuse un joueur hors du groupe, ou un pseudo en session solo', () => {
      expect(addMmrPoint(G, '2v2', 900, 20, 'Inconnu')).toBeNull()
      expect(addMmrPoint(S, '2v2', 900, 20, 'Bob')).toBeNull()
      expect(addMmrPoint(G, '2v2', 900, 20, 42)).toBeNull()
    })
    it("pseudo vide ou absent = profil suivi, sans champ player (données existantes inchangées)", () => {
      expect(moi.mmr![0]).toEqual({ at: 10, mode: '2v2', mmr: 1100 })
      expect(addMmrPoint(G, '2v2', 1000, 5, '')!.mmr![0].player).toBeUndefined()
      expect(mmrOf(duo.mmr, 'Bob')).toHaveLength(1)
    })
  })
})