import { app } from 'electron'
import { join } from 'node:path'
import { readFileSync, writeFileSync, renameSync } from 'node:fs'
import type { Session } from '../core/types'

export interface Data {
  playerName: string
  sessions: Session[]
}

// shortcut: fichier JSON (réécrit en entier), suffisant pour quelques milliers de matchs ; passer à SQLite au-delà.
const file = () => join(app.getPath('userData'), 'kickoff-data.json')

export function load(): Data {
  try {
    const d = JSON.parse(readFileSync(file(), 'utf8'))
    return { playerName: String(d.playerName ?? ''), sessions: Array.isArray(d.sessions) ? d.sessions : [] }
  } catch {
    return { playerName: '', sessions: [] }
  }
}

export function save(d: Data): void {
  const tmp = file() + '.tmp'
  writeFileSync(tmp, JSON.stringify(d))
  renameSync(tmp, file()) // écriture atomique : pas de fichier tronqué en cas de crash
}
