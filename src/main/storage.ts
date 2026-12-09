import { readFileSync, writeFileSync, renameSync } from 'node:fs'
import { migrate, type Data } from '../core/profiles'

// shortcut: fichier JSON (réécrit en entier), suffisant pour quelques milliers de matchs ; passer à SQLite au-delà.
const EMPTY = (): Data => ({ profiles: [], activeProfileId: '', seasons: [] })

/** Lit le fichier de données ; absent, illisible ou invalide → données vides. Ancien format migré. */
export function readData(file: string, newId: () => string): Data {
  try {
    return migrate(JSON.parse(readFileSync(file, 'utf8')), newId)
  } catch {
    return EMPTY()
  }
}

export function writeData(file: string, d: Data): void {
  const tmp = file + '.tmp'
  writeFileSync(tmp, JSON.stringify(d))
  renameSync(tmp, file) // écriture atomique : pas de fichier tronqué en cas de crash
}
