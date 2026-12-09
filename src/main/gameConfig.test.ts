import { afterAll, describe, expect, it } from 'vitest'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { configureGame, findGameDir, gameStatus } from './gameConfig'

const root = mkdtempSync(join(tmpdir(), 'kickoff-game-'))
afterAll(() => rmSync(root, { recursive: true, force: true }))
const game = (name: string, content?: string) => {
  const dir = join(root, name)
  mkdirSync(join(dir, 'TAGame', 'Config'), { recursive: true })
  if (content !== undefined) writeFileSync(join(dir, 'TAGame', 'Config', 'DefaultStatsAPI.ini'), content)
  return dir
}
const ini = (dir: string) => join(dir, 'TAGame', 'Config', 'DefaultStatsAPI.ini')

describe('configuration du jeu', () => {
  it('trouve le premier dossier contenant le fichier, sinon null', () => {
    const ok = game('ok', 'PacketSendRate=0\n')
    expect(findGameDir([join(root, 'absent'), game('vide'), ok])).toBe(ok)
    expect(findGameDir([join(root, 'absent')])).toBeNull()
  })
  it('statut : dossier inconnu, fichier absent, valeur lue', () => {
    expect(gameStatus(null)).toEqual({ dir: null, rate: null })
    expect(gameStatus(game('sans-ini'))).toEqual({ dir: null, rate: null })
    const d = game('lu', 'PacketSendRate=0\n')
    expect(gameStatus(d)).toEqual({ dir: d, rate: 0 })
  })
  it('configure : passe à 30, sauvegarde l’original une seule fois', () => {
    const d = game('conf', 'Port=1\r\nPacketSendRate=0\r\n')
    expect(configureGame(d).rate).toBe(30)
    expect(readFileSync(ini(d), 'utf8')).toBe('Port=1\r\nPacketSendRate=30\r\n')
    expect(readFileSync(ini(d) + '.kickoff.bak', 'utf8')).toBe('Port=1\r\nPacketSendRate=0\r\n')
    configureGame(d) // 2e appel : la sauvegarde d'origine n'est pas écrasée
    expect(readFileSync(ini(d) + '.kickoff.bak', 'utf8')).toBe('Port=1\r\nPacketSendRate=0\r\n')
  })
  it('configure : fichier absent → erreur, rien créé', () => {
    const d = game('rien')
    const r = configureGame(d)
    expect(r.error).toBeTruthy()
    expect(existsSync(ini(d))).toBe(false)
  })
})
