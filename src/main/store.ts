import { app } from 'electron'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import type { Data } from '../core/profiles'
import { copyFileSync, existsSync } from 'node:fs'
import { readData, writeData } from './storage'

export type { Data }

const file = () => join(app.getPath('userData'), 'kickoff-data.json')

export const load = (): Data => readData(file(), randomUUID)
export const save = (d: Data): void => writeData(file(), d)

/** Copie de sécurité avant une opération irréversible (compactage) ; une seule copie, écrasée à chaque fois. */
export function backup(): void {
  if (existsSync(file())) copyFileSync(file(), file() + '.avant-compactage.bak')
}
