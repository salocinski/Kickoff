import { app } from 'electron'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { migrate, type Data } from '../core/profiles'
import { copyFileSync, existsSync, readFileSync, rmSync, statSync } from 'node:fs'
import { readData, writeData } from './storage'

export type { Data }

const file = () => join(app.getPath('userData'), 'kickoff-data.json')

export const load = (): Data => readData(file(), randomUUID)
export const save = (d: Data): void => writeData(file(), d)

/** Copie de sécurité avant une opération irréversible (compactage, restauration) ; une seule copie par motif, écrasée à chaque fois. */
export function backup(motif = 'avant-compactage'): void {
  if (existsSync(file())) copyFileSync(file(), file() + '.' + motif + '.bak')
}

/** Supprime les copies de sécurité automatiques : elles contiennent des données que l'utilisateur vient d'effacer. */
export function eraseBackups(): void {
  for (const motif of ['avant-compactage', 'avant-restauration']) rmSync(file() + '.' + motif + '.bak', { force: true })
}

/** Sauvegarde complète (profils, sessions, saisons, équipes) dans le fichier choisi par l'utilisateur. */
export const exportTo = (path: string, d: Data): void => writeData(path, d)

const MAX_BACKUP = 50 * 1024 * 1024
/** Lit une sauvegarde ; null si le fichier est illisible, trop gros ou ne contient aucun profil (on n'écrase jamais des données par du vide). */
export function readBackup(path: string): Data | null {
  try {
    if (statSync(path).size > MAX_BACKUP) return null
    const d = migrate(JSON.parse(readFileSync(path, 'utf8')), randomUUID)
    return d.profiles.length ? d : null
  } catch {
    return null
  }
}
