import type { MatchRecord, PlayerLine } from './types'
import type { Roster, RosterPlayer } from './scoreboard'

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
  private lastMates = new Map<string, PlayerState[]>() // MatchGuid -> dernières lignes des coéquipiers suivis
  private scores = new Map<string, { f: number; a: number }>() // MatchGuid -> buts pour / contre de l'équipe du joueur
  private rosters = new Map<string, RosterPlayer[]>() // MatchGuid -> tous les joueurs (équipe, score) : lecture du tableau des scores
  private mates = new Set<string>() // pseudos suivis (minuscules)
  private onlyPlaylist = 0 // 0 = tous les modes

  /** Appelé à la fin d'un match suivi, avec les équipes et scores : sert à retrouver les lignes du tableau des scores. */
  onRoster?: (r: Roster) => void
  onPlaylist?: (playlist: number) => void // le mode du match est connu (1re mise à jour du match), avant sa fin

  constructor(
    private playerName: string,
    private onMatch: (m: MatchRecord) => void,
    private now: () => number = Date.now
  ) {}

  setPlayerName(name: string): void {
    this.playerName = name
  }

  /** Coéquipiers à suivre (session de groupe) ; vide = session solo. */
  setMates(names: string[]): void {
    this.mates = new Set(names.map((n) => n.trim().toLowerCase()).filter(Boolean))
  }

  /** Ne garde que les matchs de ce mode (PlaylistId) ; 0 = tous. Un match d'un autre mode est ignoré. */
  setPlaylist(id: number): void {
    this.onlyPlaylist = id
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
      if (me) {
        this.lastPlayer.set(guid, me)
        this.rosters.set(guid, (data.Players as PlayerState[]).flatMap((p) => (p.Name && typeof p.TeamNum === 'number' ? [{ name: p.Name, team: p.TeamNum, score: p.Score ?? 0 }] : [])))
        const mates = (data.Players as PlayerState[]).filter((p) => p !== me && p.TeamNum === me.TeamNum && this.mates.has(p.Name?.toLowerCase() ?? ''))
        this.lastMates.set(guid, mates)
        const teams = (data.Game as { Teams?: { TeamNum?: number; Score?: number }[] } | undefined)?.Teams
        const mine = teams?.find((t) => t.TeamNum === me.TeamNum)
        const opp = teams?.find((t) => t.TeamNum !== me.TeamNum)
        if (typeof mine?.Score === 'number' && typeof opp?.Score === 'number') this.scores.set(guid, { f: mine.Score, a: opp.Score })
      }
      const pid = (data.Game as { PlaylistId?: unknown } | undefined)?.PlaylistId
      if (typeof pid === 'number') { if (!this.playlists.has(guid)) this.onPlaylist?.(pid); this.playlists.set(guid, pid) }
    } else if (msg.Event === 'MatchEnded') {
      const me = this.lastPlayer.get(guid)
      const winner = data.WinnerTeamNum
      const playlist = this.playlists.get(guid) ?? 0
      const sc = this.scores.get(guid)
      if (me && typeof winner === 'number' && typeof me.TeamNum === 'number' && (!this.onlyPlaylist || playlist === this.onlyPlaylist)) {
        const mates: PlayerLine[] = (this.lastMates.get(guid) ?? []).map((p) => ({ name: p.Name ?? '', goals: p.Goals ?? 0, assists: p.Assists ?? 0, shots: p.Shots ?? 0, saves: p.Saves ?? 0, score: p.Score ?? 0 }))
        this.onMatch({
          id: guid,
          endedAt: this.now(),
          won: me.TeamNum === winner,
          score: me.Score ?? 0,
          goals: me.Goals ?? 0,
          assists: me.Assists ?? 0,
          shots: me.Shots ?? 0,
          saves: me.Saves ?? 0,
          playlist,
          ...(sc ? { goalsFor: sc.f, goalsAgainst: sc.a } : {}),
          ...(mates.length ? { mates } : {})
        })
        this.onRoster?.({ id: guid, won: me.TeamNum === winner, playlist, team: me.TeamNum, players: this.rosters.get(guid) ?? [] })
      }
      this.lastPlayer.delete(guid)
      this.lastMates.delete(guid)
      this.playlists.delete(guid)
      this.scores.delete(guid)
      this.rosters.delete(guid)
    } else if (msg.Event === 'MatchDestroyed') {
      this.lastPlayer.delete(guid)
      this.lastMates.delete(guid)
      this.playlists.delete(guid)
      this.scores.delete(guid)
      this.rosters.delete(guid)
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