export interface MatchRecord {
  id: string // MatchGuid
  endedAt: number
  won: boolean
  score: number
  goals: number
  assists: number
  shots: number
  saves: number
  playlist: number // Game.PlaylistId de l'API Stats ; 0 = inconnu
  goalsFor?: number // score de l'équipe du joueur (absent : anciens matchs)
  goalsAgainst?: number // score de l'équipe adverse
  mates?: PlayerLine[] // session de groupe : stats des coéquipiers suivis dans ce match
}

/** Stats d'un coéquipier suivi, dans un match. */
export interface PlayerLine {
  name: string
  goals: number
  assists: number
  shots: number
  saves: number
  score: number
}

/** Session de groupe : nom de l'équipe et pseudos des coéquipiers suivis. */
export interface Group {
  name: string
  mates: string[]
  teamId?: string // session d'une équipe enregistrée
}

/** MMR saisi à la main (l'API Stats n'en envoie pas) ; un point par saisie, par mode classé. */
export interface MmrPoint {
  at: number
  mode: '1v1' | '2v2' | '3v3'
  mmr: number
  player?: string // pseudo du coéquipier suivi ; absent = profil suivi (anciennes données comprises)
}

export interface Session {
  id: string
  startedAt: number
  endedAt?: number
  matches: MatchRecord[]
  mmr?: MmrPoint[]
  playlist?: number // mode de jeu choisi pour la session ; absent ou 0 = tous les modes
  group?: Group // absent = session solo
}

export interface Stats {
  matches: number
  wins: number
  losses: number
  winRate: number // 0..1
  avgGoals: number
  avgAssists: number
  avgShots: number
  avgSaves: number
  shotAccuracy: number // buts / tirs sur l'ensemble des matchs, 0..1
  avgScore: number
}