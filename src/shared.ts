import type { MmrPoint, Session, Stats } from './core/types'
import type { ModeAgg, ModeStats } from './core/stats'
import type { GameStatus } from './main/gameConfig'
import type { Season } from './core/seasons'
import type { TeamArchive } from './core/group'
import type { HudDensity, HudStyle } from './core/profiles'

/** Équipe enregistrée vue par l'interface : joueurs existants, disponibilité pour le profil actif. */
export interface TeamInfo {
  id: string
  name: string
  members: ProfileInfo[] // joueurs dont le profil existe encore
  incomplete: boolean // un profil de l'équipe a été supprimé
  available: boolean // utilisable : équipe complète dont le profil actif fait partie
}

export interface ProfileInfo {
  id: string
  name: string // pseudo en jeu
  hidden?: boolean // masqué de la barre latérale (sauf s'il est suivi)
  mmr?: MmrPoint[] // MMR de départ saisi dans les Paramètres (une valeur par mode au plus)
}

/** Options de démarrage : mode de jeu (PlaylistId, 0 = tous) et, en groupe, profils des coéquipiers et nom d'équipe. */
export interface SessionOptions {
  playlist?: number
  mateIds?: string[]
  team?: string
  teamId?: string // équipe enregistrée : joueurs et nom viennent de l'équipe (mateIds et team ignorés)
}

export interface AppState {
  version: string // version de l'application
  profiles: ProfileInfo[]
  activeProfileId: string // '' si aucun profil
  mainProfileId: string // profil principal : suivi à chaque lancement, toujours affiché ; '' si aucun profil
  settings: { autoHud: boolean; hudDensity: HudDensity; hudStyle: HudStyle; openAtLogin: boolean } // mini-HUD automatique, sa densité (cartouche) et son style ; démarrage avec Windows (état du système)
  playerName: string // pseudo du profil actif
  connected: boolean // WebSocket du jeu connecté
  autoMmr: string // dernier état de la lecture automatique du MMR ('' = aucun)
  game: GameStatus // config de l'API Stats du jeu (PacketSendRate)
  seasons: Season[] // saisons définies par l'utilisateur, triées par début
  teams: TeamInfo[] // équipes enregistrées
  current: Session | null
  currentStats: Stats
  currentByMode: ModeStats[] // session en cours, un bloc par mode joué
  history: Session[] // sessions clôturées du profil actif, plus récentes d'abord
  archive: Record<string, ModeAgg[]> // saisons clôturées du profil actif : totaux par mode (détail supprimé)
  teamArchive: TeamArchive // sessions de groupe des saisons clôturées : totaux par équipe et par joueur
  totalStats: Stats // cumul du profil actif (y compris la session en cours)
}

export interface KickoffApi {
  getState(): Promise<AppState>
  addProfile(name: string): Promise<boolean> // false si pseudo vide/déjà pris ou session en cours
  selectProfile(id: string): Promise<boolean>
  renameProfile(id: string, name: string): Promise<boolean>
  removeProfile(id: string): Promise<boolean> // false si c'est le profil principal alors qu'il en reste d'autres
  setMainProfile(id: string): Promise<boolean>
  setProfileHidden(id: string, hidden: boolean): Promise<boolean> // false pour le profil principal (toujours affiché)
  setProfileMmr(id: string, mode: '1v1' | '2v2' | '3v3', mmr: number): Promise<boolean> // MMR de départ d'un profil, hors session ; false si profil, mode ou valeur (entier de 0 à 3000) invalide
  setSetting(key: 'autoHud' | 'openAtLogin' | 'hudDensity' | 'hudStyle', value: boolean | HudDensity | HudStyle): Promise<boolean> // hudDensity, hudStyle : valeur inconnue refusée (false) ; openAtLogin : application installée seulement
  exportData(): Promise<'ok' | 'cancel'>
  eraseData(scope: { history: boolean; all: boolean }): Promise<'ok' | 'cancel' | 'busy'> // efface après confirmation détaillée ; all inclut l'historique ; irréversible
  restoreData(): Promise<'ok' | 'cancel' | 'invalid' | 'busy'> // remplace toutes les données après confirmation et copie de sécurité
  configureGame(): Promise<boolean> // PacketSendRate=30 dans le dossier du jeu détecté ; false si échec
  chooseGameDir(): Promise<boolean> // sélection manuelle ; false si annulé ou mauvais dossier
  addSeason(name: string, day: string): Promise<boolean> // day = AAAA-MM-JJ ; false si nom vide/pris, date invalide ou déjà utilisée
  closeSeason(id: string): Promise<boolean> // clôture à l'instant présent et remplace ses matchs par des moyennes ; false si déjà close ou session en cours
  reopenSeason(id: string): Promise<boolean>
  removeSeason(id: string): Promise<boolean>
  createTeam(name: string, memberIds: string[]): Promise<boolean> // équipe de 2 ou 3 profils, non modifiable ; false si nom vide/pris ou profils invalides
  removeTeam(id: string): Promise<boolean> // les sessions passées sont conservées
  startSession(opts?: SessionOptions): Promise<void>
  stopSession(): Promise<void>
  setMmr(mode: '1v1' | '2v2' | '3v3', mmr: number, player?: string): Promise<boolean> // MMR saisi pendant la session (player = coéquipier, absent = profil suivi) ; false si pas de session, valeur ou joueur invalide
  toggleHud(): Promise<boolean> // ouvre ou ferme le mini-HUD ; renvoie true s'il est ouvert
  resizeHud(expanded: boolean): Promise<void> // taille repliée ou dépliée (appelé depuis le HUD)
  onState(cb: (s: AppState) => void): void
}