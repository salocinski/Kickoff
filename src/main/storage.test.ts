import { afterAll, describe, expect, it } from 'vitest'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { readData, writeData } from './storage'
import type { Data } from '../core/profiles'

const dir = mkdtempSync(join(tmpdir(), 'kickoff-test-'))
afterAll(() => rmSync(dir, { recursive: true, force: true }))
const f = (name: string) => join(dir, name)
const EMPTY: Data = { profiles: [], activeProfileId: '', seasons: [] }
const data: Data = { profiles: [{ id: 'a', name: 'Moi', sessions: [{ id: 's', startedAt: 1, matches: [] }] }], activeProfileId: 'a', seasons: [{ id: 'x', name: 'Saison 1', start: 5 }] }

describe('stockage', () => {
  it('fichier absent ou JSON corrompu → données vides', () => {
    expect(readData(f('absent.json'), () => 'x')).toEqual(EMPTY)
    writeFileSync(f('corrompu.json'), '{"profiles": [')
    expect(readData(f('corrompu.json'), () => 'x')).toEqual(EMPTY)
  })
  it('JSON valide mais de mauvaise forme → données vides', () => {
    writeFileSync(f('forme.json'), '[1, 2]')
    expect(readData(f('forme.json'), () => 'x')).toEqual(EMPTY)
  })
  it('écriture puis lecture : mêmes données, aucun fichier temporaire', () => {
    writeData(f('ok.json'), data)
    expect(readData(f('ok.json'), () => 'x')).toEqual(data)
    expect(existsSync(f('ok.json.tmp'))).toBe(false)
  })
  it('une nouvelle écriture remplace entièrement la précédente', () => {
    writeData(f('re.json'), data)
    writeData(f('re.json'), EMPTY)
    expect(JSON.parse(readFileSync(f('re.json'), 'utf8'))).toEqual(EMPTY)
  })
  it('ancien format (pseudo + sessions) : migré en premier profil', () => {
    writeFileSync(f('ancien.json'), JSON.stringify({ playerName: 'Moi', sessions: [{ id: 's', startedAt: 1, matches: [] }] }))
    expect(readData(f('ancien.json'), () => 'p1')).toEqual({ profiles: [{ id: 'p1', name: 'Moi', sessions: [{ id: 's', startedAt: 1, matches: [] }] }], activeProfileId: 'p1', seasons: [] })
  })
})
