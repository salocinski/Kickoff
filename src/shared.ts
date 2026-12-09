import type { Session, Stats } from './core/types'
import type { ModeAgg, ModeStats } from './core/stats'
import type { GameStatus } from './main/gameConfig'
import type { Season } from './core/seasons'

export interface ProfileInfo {
  id: string
  name: string // pseudo en jeu
}

export interface AppState {
  profiles: ProfileInfo[]
  activeProfileId: string // '' si aucun profil
  playerName: string // pseudo du profil actif
  connected: boolean // WebSocket du jeu connecté
  game: GameStatus // config de l'API Stats du jeu (PacketSendRate)
  seasons: Season[] // saisons définies par l'utilisateur, triées par début
  current: Session | null
  currentStats: Stats
  currentByMode: ModeStats[] // session en cours, un bloc par mode joué
  history: Session[] // sessions clôturées du profil actif, plus récentes d'abord
  archive: Record<string, ModeAgg[]> // saisons clôturées du profil actif : totaux par mode (détail supprimé)
  totalStats: Stats // cumul du profil actif (y compris la session en cours)
}

export interface KickoffApi {
  getState(): Promise<AppState>
  addProfile(name: string): Promise<boolean> // false si pseudo vide/déjà pris ou session en cours
  selectProfile(id: string): Promise<boolean>
  renameProfile(id: string, name: string): Promise<boolean>
  removeProfile(id: string): Promise<boolean>
  configureGame(): Promise<boolean> // PacketSendRate=30 dans le dossier du jeu détecté ; false si échec
  chooseGameDir(): Promise<boolean> // sélection manuelle ; false si annulé ou mauvais dossier
  addSeason(name: string, day: string): Promise<boolean> // day = AAAA-MM-JJ ; false si nom vide/pris, date invalide ou déjà utilisée
  closeSeason(id: string): Promise<boolean> // clôture à l'instant présent et remplace ses matchs par des moyennes ; false si déjà close ou session en cours
  reopenSeason(id: string): Promise<boolean>
  removeSeason(id: string): Promise<boolean>
  startSession(): Promise<void>
  stopSession(): Promise<void>
  setMmr(mode: '1v1' | '2v2' | '3v3', mmr: number): Promise<boolean> // MMR saisi pendant la session ; false si pas de session ou valeur invalide
  onState(cb: (s: AppState) => void): void
}