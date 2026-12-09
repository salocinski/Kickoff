import type { Session, Stats } from './core/types'
import type { ModeStats } from './core/stats'

export interface ProfileInfo {
  id: string
  name: string // pseudo en jeu
}

export interface AppState {
  profiles: ProfileInfo[]
  activeProfileId: string // '' si aucun profil
  playerName: string // pseudo du profil actif
  connected: boolean // WebSocket du jeu connecté
  current: Session | null
  currentStats: Stats
  currentByMode: ModeStats[] // session en cours, un bloc par mode joué
  history: Session[] // sessions clôturées du profil actif, plus récentes d'abord
  totalStats: Stats // cumul du profil actif (y compris la session en cours)
}

export interface KickoffApi {
  getState(): Promise<AppState>
  addProfile(name: string): Promise<boolean> // false si pseudo vide/déjà pris ou session en cours
  selectProfile(id: string): Promise<boolean>
  renameProfile(id: string, name: string): Promise<boolean>
  removeProfile(id: string): Promise<boolean>
  startSession(): Promise<void>
  stopSession(): Promise<void>
  onState(cb: (s: AppState) => void): void
}