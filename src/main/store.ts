import { app } from 'electron'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { readFileSync, writeFileSync, renameSync } from 'node:fs'
import { migrate, type Data } from '../core/profiles'

export type { Data }

// shortcut: fichier JSON (réécrit en entier), suffisant pour quelques milliers de matchs ; passer à SQLite au-delà.
const file = () => join(app.getPath('userData'), 'kickoff-data.json')

export function load(): Data {
  try {
    return migrate(JSON.parse(readFileSync(file(), 'utf8')), randomUUID)
  } catch {
    return { profiles: [], activeProfileId: '' }
  }
}

export function save(d: Data): void {
  const tmp = file() + '.tmp'
  writeFileSync(tmp, JSON.stringify(d))
  renameSync(tmp, file()) // écriture atomique : pas de fichier tronqué en cas de crash
}
