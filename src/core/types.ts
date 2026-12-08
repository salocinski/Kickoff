export interface MatchRecord {
  id: string // MatchGuid
  endedAt: number
  won: boolean
  score: number
  goals: number
  assists: number
  shots: number
  saves: number
}

export interface Session {
  id: string
  startedAt: number
  endedAt?: number
  matches: MatchRecord[]
}

export interface Stats {
  matches: number
  wins: number
  losses: number
  winRate: number // 0..1
  avgGoals: number
  avgAssists: number
  avgShots: number
  avgScore: number
}
