import { copyFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { getPacketSendRate, setPacketSendRate } from '../core/ini'

export const ENABLED_RATE = 30
export interface GameStatus {
  dir: string | null // dossier de Rocket League reconnu (contient le fichier de config), sinon null
  rate: number | null // PacketSendRate lu (0 = API Stats désactivée)
  error?: string
}

const iniOf = (dir: string) => join(dir, 'TAGame', 'Config', 'DefaultStatsAPI.ini')

// shortcut: emplacements courants seulement (Steam, Epic, dossier racine) sur C: à F: ; sinon l'utilisateur choisit le dossier.
export function candidateDirs(): string[] {
  return ['C', 'D', 'E', 'F'].flatMap((d) => [
    d + ':/Program Files (x86)/Steam/steamapps/common/rocketleague',
    d + ':/SteamLibrary/steamapps/common/rocketleague',
    d + ':/Program Files/Epic Games/rocketleague',
    d + ':/rocketleague'
  ])
}

export const findGameDir = (candidates: string[] = candidateDirs()): string | null =>
  candidates.find((d) => existsSync(iniOf(d))) ?? null

export function gameStatus(dir: string | null): GameStatus {
  if (!dir || !existsSync(iniOf(dir))) return { dir: null, rate: null }
  try {
    return { dir, rate: getPacketSendRate(readFileSync(iniOf(dir), 'utf8')) }
  } catch {
    return { dir, rate: null, error: 'Lecture du fichier impossible' }
  }
}

/** Règle PacketSendRate=30 dans le seul fichier DefaultStatsAPI.ini ; sauvegarde d'origine conservée (.kickoff.bak). */
export function configureGame(dir: string): GameStatus {
  const f = iniOf(dir)
  if (!existsSync(f)) return { dir: null, rate: null, error: 'DefaultStatsAPI.ini introuvable dans ce dossier' }
  try {
    const bak = f + '.kickoff.bak'
    if (!existsSync(bak)) copyFileSync(f, bak)
    writeFileSync(f, setPacketSendRate(readFileSync(f, 'utf8'), ENABLED_RATE))
    return gameStatus(dir)
  } catch {
    return { ...gameStatus(dir), error: 'Écriture impossible (droits insuffisants ?)' }
  }
}
