import type { MatchRecord } from './types'

interface PlayerState {
  Name?: string
  TeamNum?: number
  Score?: number
  Goals?: number
  Assists?: number
  Shots?: number
  Saves?: number
}

/**
 * Transforme le flux de messages de l'API Stats de Rocket League en matchs terminés
 * pour un joueur donné. Un match abandonné (MatchDestroyed sans MatchEnded) est ignoré.
 */
export class MatchTracker {
  private lastPlayer = new Map<string, PlayerState>() // MatchGuid -> dernière ligne du joueur
  private playlists = new Map<string, number>() // MatchGuid -> PlaylistId

  constructor(
    private playerName: string,
    private onMatch: (m: MatchRecord) => void,
    private now: () => number = Date.now
  ) {}

  setPlayerName(name: string): void {
    this.playerName = name
  }

  /** Reçoit le texte brut d'un message WebSocket ; un message invalide est ignoré. */
  handle(raw: string): void {
    let msg: { Event?: unknown; Data?: unknown }
    try {
      msg = JSON.parse(raw)
    } catch {
      return
    }
    const data = parseData(msg.Data)
    if (!data || typeof msg.Event !== 'string') return
    const guid = typeof data.MatchGuid === 'string' ? data.MatchGuid : ''

    if (msg.Event === 'UpdateState' && Array.isArray(data.Players)) {
      const me = (data.Players as PlayerState[]).find(
        (p) => p.Name?.toLowerCase() === this.playerName.trim().toLowerCase()
      )
      if (me) this.lastPlayer.set(guid, me)
      const pid = (data.Game as { PlaylistId?: unknown } | undefined)?.PlaylistId
      if (typeof pid === 'number') this.playlists.set(guid, pid)
    } else if (msg.Event === 'MatchEnded') {
      const me = this.lastPlayer.get(guid)
      const winner = data.WinnerTeamNum
      if (me && typeof winner === 'number' && typeof me.TeamNum === 'number') {
        this.onMatch({
          id: guid,
          endedAt: this.now(),
          won: me.TeamNum === winner,
          score: me.Score ?? 0,
          goals: me.Goals ?? 0,
          assists: me.Assists ?? 0,
          shots: me.Shots ?? 0,
          saves: me.Saves ?? 0,
          playlist: this.playlists.get(guid) ?? 0
        })
      }
      this.lastPlayer.delete(guid)
      this.playlists.delete(guid)
    } else if (msg.Event === 'MatchDestroyed') {
      this.lastPlayer.delete(guid)
      this.playlists.delete(guid)
    }
  }
}

// Selon la version de l'API, Data est un objet ou une chaîne JSON.
function parseData(d: unknown): Record<string, unknown> | null {
  if (typeof d === 'string') {
    try {
      d = JSON.parse(d)
    } catch {
      return null
    }
  }
  return d && typeof d === 'object' ? (d as Record<string, unknown>) : null
}
