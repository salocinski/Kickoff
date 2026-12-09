import { app } from 'electron'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import type { Data } from '../core/profiles'
import { readData, writeData } from './storage'

export type { Data }

const file = () => join(app.getPath('userData'), 'kickoff-data.json')

export const load = (): Data => readData(file(), randomUUID)
export const save = (d: Data): void => writeData(file(), d)
