import { describe, expect, it } from 'vitest'
import { lastMmr, parseRow, planMmr, rowOf, seedMmr, type Roster } from './scoreboard'
import type { Session } from './types'

// Textes d'OCR réels relevés sur des captures de fin de match (écran 1920x1080)
describe('parseRow', () => {
  it('lit variation et total', () => {
    expect(parseRow('+15 921.i.')).toMatchObject({ delta: 15, mmr: 921 })
    expect(parseRow('+10 910 .W')).toMatchObject({ delta: 10, mmr: 910 })
    expect(parseRow('878 .i.\r\n-12')).toMatchObject({ delta: -12, mmr: 878 })
  })
  it('variation seule, ou bruit avant elle', () => {
    expect(parseRow('9��.i-\r\n-10')).toMatchObject({ delta: -10, mmr: null })
    expect(parseRow('-10')).toMatchObject({ delta: -10, mmr: null })
  })
  it('illisible ou aberrant : null', () => {
    expect(parseRow('-S 906 Bi-')).toMatchObject({ delta: null, mmr: 906 })
    expect(parseRow('--49 912.i.')).toMatchObject({ delta: null, mmr: 912 })
    expect(parseRow('')).toMatchObject({ delta: null, mmr: null })
    expect(parseRow('+9 908')).toMatchObject({ delta: 9, mmr: 908 }) // deux zones OCR concaténées (KIC-073)
  })
})

const P = (name: string, team: number, score: number) => ({ name, team, score })
const win: Roster = { id: 'a', won: true, playlist: 11, team: 0, players: [P('Salocinski', 0, 158), P('Mate', 0, 393), P('A', 1, 137), P('B', 1, 42)] }
const loss: Roster = { id: 'b', won: false, playlist: 11, team: 1, players: [P('Hennyun', 0, 322), P('Speed', 0, 196), P('Mex', 1, 310), P('Salocinski', 1, 86)] }

describe('rowOf', () => {
  it('classe par score décroissant dans son équipe', () => {
    expect(rowOf(win, 'Mate', 2)).toBe(0)
    expect(rowOf(win, 'salocinski', 2)).toBe(1)
    expect(rowOf(loss, 'Salocinski', 2)).toBe(1)
  })
  it('ambigu : égalité de score, joueur parti ou inconnu', () => {
    expect(rowOf({ ...win, players: [P('Salocinski', 0, 100), P('Mate', 0, 100), P('A', 1, 1), P('B', 1, 2)] }, 'Mate', 2)).toBeNull()
    expect(rowOf({ ...win, players: win.players.slice(1) }, 'Mate', 2)).toBeNull()
    expect(rowOf(win, 'Inconnu', 2)).toBeNull()
  })
})

describe('planMmr', () => {
  const rowsWin = [parseRow('+15 921.i.'), parseRow('+10 910 .W')]
  it('victoire : tous les joueurs suivis, total lu = base + variation', () => {
    const t = [{ name: 'Salocinski', key: '', base: 900 }, { name: 'Mate', key: 'Mate', base: 906 }]
    expect(planMmr(win, rowsWin, t, 2)).toEqual([{ key: '', mmr: 910 }, { key: 'Mate', mmr: 921 }])
  })
  it('défaite : variation seule + dernier MMR connu', () => {
    const rows = [parseRow('-11'), parseRow('9��.i-\r\n-10')]
    expect(planMmr(loss, rows, [{ name: 'Salocinski', key: '', base: 910 }], 2)).toEqual([{ key: '', mmr: 900 }])
  })
  it('sans base : utilise le total lu ; sans base ni total : rien', () => {
    expect(planMmr(win, rowsWin, [{ name: 'Salocinski', key: '' }], 2)).toEqual([{ key: '', mmr: 910 }])
    expect(planMmr(loss, [parseRow('-11'), parseRow('-10')], [{ name: 'Salocinski', key: '' }], 2)).toEqual([])
  })
  it('contrôles : signe contraire au résultat, ligne ambiguë', () => {
    expect(planMmr(loss, rowsWin, [{ name: 'Salocinski', key: '', base: 910 }], 2)).toEqual([])
    expect(planMmr({ ...win, players: win.players.slice(1) }, rowsWin, [{ name: 'Mate', key: 'Mate', base: 700 }], 2)).toEqual([])
  })
})

describe('planMmr : base périmée', () => {
  it('le total lu prime sur base + variation', () => {
    expect(planMmr(win, [parseRow('+15 921.i.'), parseRow('+10 910 .W')], [{ name: 'Salocinski', key: '', base: 850 }], 2)).toEqual([{ key: '', mmr: 910 }])
  })
})

describe('planMmr : total voisin de la base', () => {
  const me = (base?: number) => [{ name: 'Salocinski', key: '', base }]
  it('sans variation lisible, le total dans base ± 30 et dans le bon sens suffit', () => {
    expect(planMmr(win, [parseRow('921'), parseRow('910 ')], me(900), 2)).toEqual([{ key: '', mmr: 910 }])
    expect(planMmr(win, [parseRow(''), parseRow('+13 7251 +13 725')], me(712), 2)).toEqual([{ key: '', mmr: 725 }])
  })
  it('rien sans variation si le total égale la base, va dans le mauvais sens, sort de la marge ou est ambigu', () => {
    for (const text of ['900', '890', '950', '905 910']) expect(planMmr(win, [parseRow(''), parseRow(text)], me(900), 2)).toEqual([])
  })
  it('joueur parti : la ligne dont le total vaut base + variation', () => {
    const left: Roster = { ...loss, players: loss.players.filter((p) => p.name !== 'Mex') }
    expect(planMmr(left, [parseRow('835 835 -9'), parseRow('822 -9 822')], me(844), 2)).toEqual([{ key: '', mmr: 835 }])
    expect(planMmr(left, [parseRow('835 -9'), parseRow('835 -9')], me(844), 2)).toEqual([])
    expect(planMmr(left, [parseRow('835'), parseRow('822')], me(844), 2)).toEqual([])
  })
})

describe('lastMmr', () => {
  const S = (at: number, mmr: number, player?: string): Session => ({ id: 's', startedAt: 0, matches: [], mmr: [{ at, mode: '2v2', mmr, ...(player ? { player } : {}) }] })
  it('le plus récent, session en cours comprise, par joueur et par mode', () => {
    expect(lastMmr(S(5, 900), [S(1, 800), S(3, 850)], '2v2')).toBe(900)
    expect(lastMmr({ ...S(5, 900), mmr: [] }, [S(1, 800), S(3, 850)], '2v2')).toBe(850)
    expect(lastMmr(S(5, 900), [], '2v2', 'Mate')).toBeUndefined()
    expect(lastMmr(S(5, 900), [], '3v3')).toBeUndefined()
  })
  it('le MMR de départ du profil sert de base s’il est le plus récent', () => {
    const base = [{ at: 9, mode: '2v2' as const, mmr: 1000 }]
    expect(lastMmr({ ...S(5, 900), mmr: [] }, [S(1, 800)], '2v2', '', base)).toBe(1000)
    expect(lastMmr(S(20, 900), [], '2v2', '', base)).toBe(900)
  })
})

describe('seedMmr', () => {
  const S = (at: number, mmr: number, player?: string): Session => ({ id: 's', startedAt: 0, matches: [], mmr: [{ at, mode: '2v2', mmr, ...(player ? { player } : {}) }] })
  const cur: Session = { id: 'c', startedAt: 9, matches: [] }
  it('reprend le dernier MMR de chaque joueur dans le mode', () => {
    expect(seedMmr(cur, [S(1, 800), S(3, 850), S(2, 700, 'Mate')], '2v2', [{ key: '' }, { key: 'Mate' }])).toEqual([{ key: '', mmr: 850 }, { key: 'Mate', mmr: 700 }])
  })
  it('rien si déjà saisi dans la session, si inconnu, ou si autre mode', () => {
    expect(seedMmr(S(9, 900), [S(1, 800)], '2v2', [{ key: '' }])).toEqual([])
    expect(seedMmr(cur, [S(1, 800)], '2v2', [{ key: 'Autre' }])).toEqual([])
    expect(seedMmr(cur, [S(1, 800)], '3v3', [{ key: '' }])).toEqual([])
  })
  it('le MMR de départ du profil sert s’il est le plus récent', () => {
    expect(seedMmr(cur, [S(1, 800)], '2v2', [{ key: '', base: [{ at: 5, mode: '2v2', mmr: 1000 }] }])).toEqual([{ key: '', mmr: 1000 }])
  })
})