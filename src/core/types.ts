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
}

/** MMR saisi à la main (l'API Stats n'en envoie pas) ; un point par saisie, par mode classé. */
export interface MmrPoint {
  at: number
  mode: '1v1' | '2v2' | '3v3'
  mmr: number
}

export interface Session {
  id: string
  startedAt: number
  endedAt?: number
  matches: MatchRecord[]
  mmr?: MmrPoint[]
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
