import type { Session, Stats } from './core/types'

export interface AppState {
  playerName: string
  connected: boolean // WebSocket du jeu connecté
  current: Session | null
  currentStats: Stats
  history: Session[] // sessions clôturées, plus récentes d'abord
  totalStats: Stats // cumul de toutes les sessions (y compris la session en cours)
}

export interface KickoffApi {
  getState(): Promise<AppState>
  setPlayerName(name: string): Promise<void>
  startSession(): Promise<void>
  stopSession(): Promise<void>
  onState(cb: (s: AppState) => void): void
}
